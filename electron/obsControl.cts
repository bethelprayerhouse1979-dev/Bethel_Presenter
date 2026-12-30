import { app, safeStorage } from 'electron';
import { createHash, randomUUID } from 'node:crypto';
import fs = require('node:fs/promises');
import net = require('node:net');
import path = require('node:path');
import { renameWithRetry } from './atomicRename.cjs';
import { remoteAddresses } from './remoteService.cjs';
import { defaultObsPort, emptyObsDetails, parseObsAction, silentDb, validObsHost, validObsPort } from '../shared/obsControl';
import type { ObsAudioInput, ObsConnectRequest, ObsControlState, ObsDiscovery, ObsFound, ObsHealth, ObsOutputPhase, ObsPreviewRestartResult, ObsSceneItem } from '../shared/obsControl';

// Speaks the obs-websocket 5.x protocol that is built into OBS Studio 28 and later.
const requestTimeout = 5000;
const connectTimeout = 6000;
const heartbeatInterval = 5000;
const retryDelays = [2000, 4000, 8000, 15_000];
const maximumMessage = 16 * 1024 * 1024;
// General, Config, Scenes, Inputs, Transitions, Outputs, SceneItems and Ui events.
const eventSubscriptions = 1 | 2 | 4 | 8 | 16 | 64 | 128 | 1024;
const reloadEvents = new Set(['SceneListChanged', 'SceneNameChanged', 'SceneCreated', 'SceneRemoved', 'CurrentSceneCollectionChanged',
  'InputCreated', 'InputRemoved', 'InputNameChanged', 'CurrentSceneTransitionChanged', 'SceneItemCreated', 'SceneItemRemoved',
  'SceneItemListReindexed']);

type Data = Record<string, unknown>;
type Target = { host: string; port: number; password: string | null };
type Waiting = { resolve: (value: Data) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> };
type Session = { socket: WebSocket; target: Target; closed: boolean; next: number; waiting: Map<string, Waiting>;
  heartbeat: ReturnType<typeof setInterval> | null; reload: ReturnType<typeof setTimeout> | null; reloading: boolean; stale: boolean; revision: number };
type SavedSettings = { host: string; port: number; autoConnect: boolean };

class ObsClosed extends Error {
  constructor(message: string, readonly retry: boolean) { super(message); }
}
class ObsRejected extends Error {}

const directory = () => path.join(app.getPath('userData'), 'obs-control');
const settingsPath = () => path.join(directory(), 'settings.json');
const passwordPath = () => path.join(directory(), 'password.bin');
const isRecord = (value: unknown): value is Data => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): string | null => typeof value === 'string' && value.length > 0 && value.length <= 1000 ? value : null;
const number = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;

let state: ObsControlState = { connection: 'disconnected', host: '127.0.0.1', port: defaultObsPort, autoConnect: false,
  passwordSaved: false, error: null, notice: null, ...emptyObsDetails() };
let session: Session | null = null;
let attempt = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let abandon: (() => void) | null = null;
let notifyTimer: ReturnType<typeof setTimeout> | null = null;
let notify: (state: ObsControlState) => void = () => {};
let loaded: Promise<void> | null = null;
let queue: Promise<void> = Promise.resolve();
let searching = false;
let capturing = false;
let restartingPreview = false;

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

function update(next: Partial<ObsControlState>): void {
  state = { ...state, ...next };
  // Faders can emit many events a second; the controls only need the latest state.
  notifyTimer ??= setTimeout(() => { notifyTimer = null; notify(structuredClone(state)); }, 30);
}

function secureStorage(): boolean {
  return process.platform === 'win32' && safeStorage.isEncryptionAvailable();
}

async function writeFile(file: string, data: string | Buffer): Promise<void> {
  await fs.mkdir(directory(), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await fs.open(temporary, 'wx');
    try { await handle.writeFile(data); await handle.sync(); } finally { await handle.close(); }
    await renameWithRetry(temporary, file);
  } finally { await fs.rm(temporary, { force: true }); }
}

async function readSettings(): Promise<SavedSettings | null> {
  let raw: string;
  try { raw = await fs.readFile(settingsPath(), 'utf8'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  const value: unknown = JSON.parse(raw);
  if (!isRecord(value) || value.version !== 1 || Object.keys(value).length !== 4 || !validObsHost(value.host) ||
      !validObsPort(value.port) || typeof value.autoConnect !== 'boolean') throw new Error('Invalid OBS connection settings.');
  return { host: value.host, port: value.port, autoConnect: value.autoConnect };
}

// The password is stored with the address it was entered for and is never offered to a different one.
async function readPassword(host: string, port: number): Promise<string | null> {
  let encrypted: Buffer;
  try { encrypted = await fs.readFile(passwordPath()); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new Error('The saved OBS password could not be read. Enter it again.', { cause: error });
  }
  if (!secureStorage()) throw new Error('Windows secure storage is unavailable, so the saved OBS password cannot be used.');
  let value: unknown;
  try { value = JSON.parse(safeStorage.decryptString(encrypted)); }
  catch (error) { throw new Error('The saved OBS password cannot be unlocked on this Windows account. Enter it again.', { cause: error }); }
  if (!isRecord(value) || value.version !== 1 || typeof value.password !== 'string' || !value.password) {
    throw new Error('The saved OBS password is invalid. Enter it again.');
  }
  return value.host === host && value.port === port ? value.password : null;
}

function initialize(): Promise<void> {
  loaded ??= serialized(async () => {
    try {
      const saved = await readSettings();
      if (!saved) return;
      // Applied first, so an unreadable password does not also lose the address.
      update(saved);
      update({ passwordSaved: await readPassword(saved.host, saved.port) !== null });
    } catch (error) {
      update({ error: `Saved OBS settings could not be loaded. ${error instanceof Error ? error.message : String(error)}` });
    }
  });
  return loaded;
}

function unreachable(target: Target): string {
  return `Could not reach OBS at ${target.host}:${target.port}. Open OBS and check Tools > WebSocket Server Settings.`;
}

function closeError(code: number, target: Target, identified: boolean): ObsClosed {
  if (code === 4009) return new ObsClosed('OBS rejected the password. Check it in OBS under Tools > WebSocket Server Settings.', false);
  if (code === 4010) return new ObsClosed('This OBS version is not supported. Use OBS Studio 28 or later.', false);
  if (code === 4011) return new ObsClosed('OBS disconnected Presenter. Connect again when you are ready.', false);
  return new ObsClosed(identified ? 'The connection to OBS was lost.' : unreachable(target), true);
}

function dispose(target: Session, reason: Error): void {
  if (target.closed) return;
  target.closed = true;
  if (target.heartbeat) clearInterval(target.heartbeat);
  if (target.reload) clearTimeout(target.reload);
  for (const item of target.waiting.values()) { clearTimeout(item.timer); item.reject(reason); }
  target.waiting.clear();
  try { target.socket.close(); } catch { /* The socket is already closed. */ }
}

function parseMessage(data: unknown): { op: number; d: Data } | null {
  if (typeof data !== 'string' || data.length > maximumMessage) return null;
  try {
    const value: unknown = JSON.parse(data);
    return isRecord(value) && typeof value.op === 'number' && isRecord(value.d) ? { op: value.op, d: value.d } : null;
  } catch { return null; }
}

function authentication(password: string, salt: string, challenge: string): string {
  const secret = createHash('sha256').update(password + salt, 'utf8').digest('base64');
  return createHash('sha256').update(secret + challenge, 'utf8').digest('base64');
}

function openSession(target: Target): Promise<Session> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://${target.host}:${target.port}`);
    const current: Session = { socket, target, closed: false, next: 0, waiting: new Map(), heartbeat: null,
      reload: null, reloading: false, stale: false, revision: 0 };
    let greeted = false;
    let identified = false;
    const end = (error: ObsClosed) => {
      clearTimeout(timer);
      const wasOpen = !current.closed;
      dispose(current, error);
      if (!identified) reject(error);
      else if (wasOpen) lost(current, error);
    };
    const timer = setTimeout(() => end(new ObsClosed(unreachable(target), true)), connectTimeout);
    abandon = () => end(new ObsClosed('The OBS connection was cancelled.', false));
    socket.onerror = () => { /* A close event with the reason always follows. */ };
    socket.onclose = (event) => end(closeError(event.code, target, identified));
    socket.onmessage = (event: MessageEvent<unknown>) => {
      if (current.closed) return;
      const message = parseMessage(event.data);
      if (!message) { end(new ObsClosed(`${target.host}:${target.port} did not answer like OBS Studio.`, false)); return; }
      const { op, d } = message;
      if (op === 0 && !greeted) {
        greeted = true;
        let answer: string | undefined;
        if (d.authentication !== undefined) {
          const { challenge, salt } = isRecord(d.authentication) ? d.authentication : {};
          if (typeof challenge !== 'string' || typeof salt !== 'string') {
            end(new ObsClosed(`${target.host}:${target.port} did not answer like OBS Studio.`, false)); return;
          }
          if (!target.password) { end(new ObsClosed('OBS needs its WebSocket password. Find it in OBS under Tools > WebSocket Server Settings.', false)); return; }
          answer = authentication(target.password, salt, challenge);
        }
        socket.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions, ...(answer ? { authentication: answer } : {}) } }));
      } else if (op === 2 && greeted && !identified) {
        identified = true;
        clearTimeout(timer);
        resolve(current);
      } else if (op === 5 && identified) {
        if (typeof d.eventType === 'string') handleEvent(current, d.eventType, isRecord(d.eventData) ? d.eventData : {});
      } else if (op === 7 && identified && typeof d.requestId === 'string') {
        const waiting = current.waiting.get(d.requestId);
        if (!waiting) return;
        current.waiting.delete(d.requestId);
        clearTimeout(waiting.timer);
        const status = isRecord(d.requestStatus) ? d.requestStatus : {};
        if (status.result === true) waiting.resolve(isRecord(d.responseData) ? d.responseData : {});
        else waiting.reject(new ObsRejected(`OBS could not do that: ${text(status.comment) ?? `error ${String(status.code)}`}`));
      }
    };
  });
}

function call(target: Session, requestType: string, requestData?: Data): Promise<Data> {
  return new Promise((resolve, reject) => {
    if (target.closed) { reject(new Error('OBS is not connected.')); return; }
    const requestId = String(++target.next);
    const timer = setTimeout(() => {
      target.waiting.delete(requestId);
      reject(new Error('OBS did not respond. The outcome is unknown; check OBS.'));
    }, requestTimeout);
    target.waiting.set(requestId, { resolve, reject, timer });
    target.socket.send(JSON.stringify({ op: 6, d: { requestType, requestId, ...(requestData ? { requestData } : {}) } }));
  });
}

// Some requests are refused by design, such as audio details for an input without audio.
async function optional(target: Session, requestType: string, requestData?: Data): Promise<Data | null> {
  try { return await call(target, requestType, requestData); }
  catch (error) { if (error instanceof ObsRejected) return null; throw error; }
}

function named(value: unknown, field: string, index?: string): string[] {
  if (!Array.isArray(value)) throw new Error('OBS returned an unexpected list.');
  const items = value.filter(isRecord);
  // OBS lists its scenes from the bottom up; show them in the order seen in OBS.
  if (index) items.sort((left, right) => (number(right[index]) ?? 0) - (number(left[index]) ?? 0));
  return items.map((item) => text(item[field])).filter((item) => item !== null);
}

async function loadItems(target: Session, scene: string | null): Promise<ObsSceneItem[]> {
  const data = scene ? await optional(target, 'GetSceneItemList', { sceneName: scene }) : null;
  if (!data || !Array.isArray(data.sceneItems)) return [];
  return data.sceneItems.filter(isRecord).flatMap((item) => {
    const id = number(item.sceneItemId);
    const name = text(item.sourceName);
    return id !== null && name && typeof item.sceneItemEnabled === 'boolean' ? [{ id, name, enabled: item.sceneItemEnabled }] : [];
  }).reverse();
}

async function loadAudio(target: Session, name: string): Promise<ObsAudioInput | null> {
  const [mute, volume] = await Promise.all([optional(target, 'GetInputMute', { inputName: name }),
    optional(target, 'GetInputVolume', { inputName: name })]);
  const volumeDb = number(volume?.inputVolumeDb);
  return typeof mute?.inputMuted === 'boolean' && volumeDb !== null ? { name, muted: mute.inputMuted, volumeDb: Math.max(silentDb, volumeDb) } : null;
}

async function loadDetails(target: Session): Promise<Partial<ObsControlState>> {
  const [version, scenes, studio, transitions, transition, stream, record, camera, inputs] = await Promise.all([
    call(target, 'GetVersion'), call(target, 'GetSceneList'), call(target, 'GetStudioModeEnabled'), call(target, 'GetSceneTransitionList'),
    optional(target, 'GetCurrentSceneTransition'), call(target, 'GetStreamStatus'), call(target, 'GetRecordStatus'),
    optional(target, 'GetVirtualCamStatus'), call(target, 'GetInputList'),
  ]);
  const studioMode = studio.studioModeEnabled === true;
  const programScene = text(scenes.currentProgramSceneName);
  const previewScene = studioMode ? text(scenes.currentPreviewSceneName) : null;
  const itemsScene = previewScene ?? programScene;
  const [audio, items] = await Promise.all([
    Promise.all(named(inputs.inputs, 'inputName').map((name) => loadAudio(target, name))), loadItems(target, itemsScene)]);
  return { obsVersion: text(version.obsVersion), scenes: named(scenes.scenes, 'sceneName', 'sceneIndex'), programScene, previewScene, studioMode,
    transitions: named(transitions.transitions, 'transitionName'), transition: text(transitions.currentSceneTransitionName),
    transitionDuration: number(transition?.transitionDuration),
    stream: stream.outputActive !== true ? 'stopped' : stream.outputReconnecting === true ? 'reconnecting' : 'active',
    record: record.outputActive !== true ? 'stopped' : record.outputPaused === true ? 'paused' : 'active',
    virtualCamera: camera ? camera.outputActive === true ? 'active' : 'stopped' : null,
    audio: audio.filter((item) => item !== null), itemsScene, items };
}

function scheduleReload(target: Session): void {
  if (target.closed) return;
  if (target.reloading) { target.stale = true; return; }
  if (target.reload) clearTimeout(target.reload);
  target.reload = setTimeout(() => {
    target.reload = null;
    target.reloading = true;
    target.stale = false;
    void loadDetails(target).then((details) => {
      if (session === target && !target.closed) update({ ...details, error: null });
    }).catch((error: unknown) => {
      if (session === target && !target.closed) update({ error: `OBS details may be out of date. ${error instanceof Error ? error.message : String(error)}` });
    }).finally(() => {
      target.reloading = false;
      if (target.stale) scheduleReload(target);
    });
  }, 200);
}

function outputPhase(data: Data, previous: ObsOutputPhase): ObsOutputPhase {
  switch (data.outputState) {
    case 'OBS_WEBSOCKET_OUTPUT_STARTING': return 'starting';
    case 'OBS_WEBSOCKET_OUTPUT_STOPPING': return 'stopping';
    case 'OBS_WEBSOCKET_OUTPUT_RECONNECTING': return 'reconnecting';
    case 'OBS_WEBSOCKET_OUTPUT_PAUSED': return 'paused';
    case 'OBS_WEBSOCKET_OUTPUT_STOPPED': return 'stopped';
    case 'OBS_WEBSOCKET_OUTPUT_STARTED': case 'OBS_WEBSOCKET_OUTPUT_RECONNECTED': case 'OBS_WEBSOCKET_OUTPUT_RESUMED': return 'active';
    default: return typeof data.outputActive === 'boolean' ? data.outputActive ? 'active' : 'stopped' : previous;
  }
}

function handleEvent(target: Session, type: string, data: Data): void {
  if (reloadEvents.has(type) || type === 'SceneItemEnableStateChanged' || type === 'CurrentProgramSceneChanged' ||
      type === 'CurrentPreviewSceneChanged' || type === 'StudioModeStateChanged') target.revision += 1;
  if (session !== target) { target.stale = true; return; }
  // A reload already in flight may carry older values than this event, so read once more after it.
  if (target.reloading) target.stale = true;
  if (reloadEvents.has(type)) { scheduleReload(target); return; }
  const scene = text(data.sceneName);
  if (type === 'CurrentProgramSceneChanged' && scene) {
    update({ programScene: scene });
    if (!state.studioMode) scheduleReload(target);
  } else if (type === 'CurrentPreviewSceneChanged' && scene) {
    update({ previewScene: scene });
    scheduleReload(target);
  } else if (type === 'StudioModeStateChanged' && typeof data.studioModeEnabled === 'boolean') {
    update({ studioMode: data.studioModeEnabled, ...(data.studioModeEnabled ? {} : { previewScene: null }) });
    scheduleReload(target);
  } else if (type === 'CurrentSceneTransitionDurationChanged') {
    update({ transitionDuration: number(data.transitionDuration) });
  } else if (type === 'StreamStateChanged') update({ stream: outputPhase(data, state.stream) });
  else if (type === 'RecordStateChanged') update({ record: outputPhase(data, state.record) });
  else if (type === 'VirtualcamStateChanged') update({ virtualCamera: outputPhase(data, state.virtualCamera ?? 'stopped') });
  else if (type === 'InputMuteStateChanged' && typeof data.inputMuted === 'boolean') {
    const muted = data.inputMuted;
    update({ audio: state.audio.map((item) => item.name === data.inputName ? { ...item, muted } : item) });
  } else if (type === 'InputVolumeChanged') {
    const volumeDb = number(data.inputVolumeDb);
    if (volumeDb !== null) update({ audio: state.audio.map((item) => item.name === data.inputName ? { ...item, volumeDb: Math.max(silentDb, volumeDb) } : item) });
  } else if (type === 'SceneItemEnableStateChanged' && scene === state.itemsScene && typeof data.sceneItemEnabled === 'boolean') {
    const enabled = data.sceneItemEnabled;
    update({ items: state.items.map((item) => item.id === data.sceneItemId ? { ...item, enabled } : item) });
  }
}

function lost(target: Session, reason: ObsClosed): void {
  if (session !== target) return;
  session = null;
  // Never leave old scenes or a LIVE label on screen once OBS cannot confirm them.
  update({ ...emptyObsDetails(), connection: reason.retry ? 'reconnecting' : 'disconnected', error: reason.message, notice: null });
  if (reason.retry) scheduleRetry(target.target, 0);
}

function scheduleRetry(target: Target, count: number): void {
  const current = attempt;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void establish(target, current).catch((error: unknown) => {
      if (current !== attempt) return;
      const retry = !(error instanceof ObsClosed) || error.retry;
      update({ connection: retry ? 'reconnecting' : 'disconnected', error: error instanceof Error ? error.message : String(error) });
      if (retry) scheduleRetry(target, count + 1);
    });
  }, retryDelays[Math.min(count, retryDelays.length - 1)]);
}

async function establish(target: Target, current: number): Promise<void> {
  const opened = await openSession(target);
  try {
    const details = await loadDetails(opened);
    if (current !== attempt) throw new ObsClosed('The OBS connection was cancelled.', false);
    if (opened.closed) throw new ObsClosed('The connection to OBS was lost.', true);
    session = opened;
    update({ ...details, connection: 'connected', error: null });
    if (opened.stale) scheduleReload(opened);
  } catch (error) {
    dispose(opened, new Error('The OBS connection was closed.'));
    throw error;
  }
  let checking = false;
  opened.heartbeat = setInterval(() => {
    if (checking) return;
    checking = true;
    // A computer that drops off the network does not close the socket, so ask regularly.
    void call(opened, 'GetStreamStatus').catch((error: unknown) => {
      if (error instanceof ObsRejected || opened.closed) return;
      const reason = new ObsClosed('OBS stopped responding.', true);
      dispose(opened, reason);
      lost(opened, reason);
    }).finally(() => { checking = false; });
  }, heartbeatInterval);
}

function cancel(): void {
  attempt += 1;
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  const current = session;
  session = null;
  if (current) dispose(current, new Error('The OBS connection was closed.'));
  // Also ends a connection that is still being opened, so stopping does not wait for its timeout.
  const stop = abandon;
  abandon = null;
  stop?.();
}

export function startObsControl(onChange: (state: ObsControlState) => void): void {
  notify = onChange;
  void initialize().then(async () => {
    if (!state.autoConnect || state.connection !== 'disconnected') return;
    const { host, port } = state;
    const target = { host, port, password: await readPassword(host, port) };
    if (state.connection !== 'disconnected') return;
    cancel();
    update({ connection: 'reconnecting' });
    scheduleRetry(target, 0);
  }).catch((error: unknown) => update({ error: error instanceof Error ? error.message : String(error) }));
}

export async function getObsControl(): Promise<ObsControlState> {
  await initialize();
  return structuredClone(state);
}

function parseConnect(value: unknown): ObsConnectRequest {
  if (!isRecord(value) || typeof value.savePassword !== 'boolean' || typeof value.autoConnect !== 'boolean') throw new Error('Invalid OBS connection.');
  if (!validObsHost(value.host)) throw new Error('Enter the OBS computer address, for example 127.0.0.1 or 192.168.1.20.');
  if (!validObsPort(value.port)) throw new Error('Enter a port from 1 to 65535. OBS normally uses 4455.');
  if (!URL.canParse(`ws://${value.host}:${value.port}`)) throw new Error('That OBS computer address is not valid.');
  if (value.password !== null && (typeof value.password !== 'string' || !value.password || value.password.length > 500)) throw new Error('Enter a valid OBS password.');
  return { host: value.host, port: value.port, password: value.password, savePassword: value.savePassword, autoConnect: value.autoConnect };
}

export async function connectObs(value: unknown): Promise<ObsControlState> {
  const request = parseConnect(value);
  await initialize();
  if (state.connection === 'connecting') throw new Error('Presenter is already connecting to OBS.');
  cancel();
  const current = attempt;
  const { host, port, autoConnect } = request;
  update({ ...emptyObsDetails(), connection: 'connecting', host, port, error: null, notice: null });
  try {
    const password = request.password ?? await readPassword(host, port);
    await establish({ host, port, password }, current);
  } catch (error) {
    if (current === attempt) update({ connection: 'disconnected', error: null });
    throw error;
  }
  let notice: string | null = null;
  try {
    await serialized(async () => {
      if (request.password && request.savePassword) {
        if (secureStorage()) await writeFile(passwordPath(), safeStorage.encryptString(JSON.stringify({ version: 1, host, port, password: request.password })));
        else notice = 'Connected. The password was not saved because Windows secure storage is unavailable.';
      } else if (!request.savePassword) await fs.rm(passwordPath(), { force: true });
      await writeFile(settingsPath(), JSON.stringify({ version: 1, host, port, autoConnect }));
    });
  } catch { notice = 'Connected, but the OBS connection settings could not be saved.'; }
  let passwordSaved = false;
  try { passwordSaved = await readPassword(host, port) !== null; } catch { /* Reported when the saved password is next needed. */ }
  if (current === attempt) update({ autoConnect, passwordSaved, notice });
  return structuredClone(state);
}

export async function disconnectObs(): Promise<ObsControlState> {
  await initialize();
  cancel();
  update({ ...emptyObsDetails(), connection: 'disconnected', error: null, notice: null });
  return structuredClone(state);
}

export async function forgetObs(): Promise<ObsControlState> {
  await disconnectObs();
  await serialized(async () => {
    await fs.rm(passwordPath(), { force: true });
    await fs.rm(settingsPath(), { force: true });
  });
  update({ host: '127.0.0.1', port: defaultObsPort, autoConnect: false, passwordSaved: false });
  return structuredClone(state);
}

export function closeObsControl(): void {
  cancel();
  notify = () => {};
}

function connected(): Session {
  if (!session || session.closed || state.connection !== 'connected') throw new Error('OBS is not connected.');
  return session;
}

export async function obsAction(value: unknown): Promise<void> {
  const action = parseObsAction(value);
  const target = connected();
  if (restartingPreview && (action.kind === 'scene' || action.kind === 'studio-mode' ||
      action.kind === 'transition' || action.kind === 'scene-item')) {
    throw new Error('Wait for the Preview source restart to finish.');
  }
  switch (action.kind) {
    case 'scene':
      if (!state.scenes.includes(action.scene)) throw new Error('That scene is no longer in OBS.');
      {
        const current = await call(target, 'GetStudioModeEnabled');
        if (typeof current.studioModeEnabled !== 'boolean' || (action.target === 'preview') !== current.studioModeEnabled) {
          scheduleReload(target);
          throw new Error('Studio Mode changed in OBS. Check it and choose the scene again.');
        }
      }
      await call(target, action.target === 'preview' ? 'SetCurrentPreviewScene' : 'SetCurrentProgramScene', { sceneName: action.scene });
      return;
    case 'studio-mode': await call(target, 'SetStudioModeEnabled', { studioModeEnabled: action.enabled }); return;
    case 'transition':
      if (!state.studioMode) throw new Error('Turn on Studio Mode before using Transition.');
      await call(target, 'TriggerStudioModeTransition'); return;
    case 'select-transition':
      if (!state.transitions.includes(action.name)) throw new Error('That transition is no longer in OBS.');
      await call(target, 'SetCurrentSceneTransition', { transitionName: action.name }); return;
    case 'transition-duration': await call(target, 'SetCurrentSceneTransitionDuration', { transitionDuration: action.milliseconds }); return;
    case 'stream': await call(target, action.active ? 'StartStream' : 'StopStream'); return;
    case 'record': await call(target, action.active ? 'StartRecord' : 'StopRecord'); return;
    case 'record-pause': await call(target, action.paused ? 'PauseRecord' : 'ResumeRecord'); return;
    case 'virtual-camera': await call(target, action.active ? 'StartVirtualCam' : 'StopVirtualCam'); return;
    case 'mute': case 'volume':
      if (!state.audio.some((item) => item.name === action.input)) throw new Error('That audio source is no longer in OBS.');
      if (action.kind === 'mute') await call(target, 'SetInputMute', { inputName: action.input, inputMuted: action.muted });
      else await call(target, 'SetInputVolume', { inputName: action.input, inputVolumeDb: action.db });
      return;
    case 'scene-item':
      if (action.scene !== state.itemsScene || !state.items.some((item) => item.id === action.id)) throw new Error('That source is no longer in the shown scene.');
      await call(target, 'SetSceneItemEnabled', { sceneName: action.scene, sceneItemId: action.id, sceneItemEnabled: action.enabled });
  }
}

type RestartGraph = { preview: Map<string, string>; live: Set<string> };

async function restartGraph(target: Session, expectedScene: string): Promise<RestartGraph> {
  const revision = target.revision;
  const [studio, scenes, inputs] = await Promise.all([
    call(target, 'GetStudioModeEnabled'), call(target, 'GetSceneList'), call(target, 'GetInputList'),
  ]);
  if (studio.studioModeEnabled !== true || text(scenes.currentPreviewSceneName) !== expectedScene) {
    throw new Error('Studio Mode or the Preview scene changed. Check OBS and try again.');
  }
  const programScene = text(scenes.currentProgramSceneName);
  if (!programScene || !Array.isArray(inputs.inputs)) throw new Error('OBS did not provide the scenes and inputs needed to check Live.');
  const kinds = new Map<string, string>();
  for (const input of inputs.inputs) {
    if (!isRecord(input)) throw new Error('OBS returned an invalid input list.');
    const name = text(input.inputName);
    const kind = text(input.inputKind);
    if (!name || !kind || kinds.has(name)) throw new Error('OBS did not identify every input. No further sources were restarted.');
    kinds.set(name, kind);
  }
  const preview = new Map<string, string>();
  const live = new Set<string>();
  let count = 0;
  async function visit(name: string, group: boolean, visibleOnly: boolean, ancestors: Set<string>): Promise<void> {
    const key = `${group ? 'group' : 'scene'}:${name}`;
    if (ancestors.has(key) || ancestors.size >= 50) throw new Error('OBS scene nesting could not be checked safely.');
    const next = new Set(ancestors).add(key);
    const response = await call(target, group ? 'GetGroupSceneItemList' : 'GetSceneItemList', { sceneName: name });
    if (!Array.isArray(response.sceneItems)) throw new Error('OBS returned an invalid scene item list.');
    for (const item of response.sceneItems) {
      if (++count > 2000 || !isRecord(item) || typeof item.sceneItemEnabled !== 'boolean') {
        throw new Error('OBS scene items could not be checked safely.');
      }
      if (visibleOnly && !item.sceneItemEnabled) continue;
      const source = text(item.sourceName);
      if (!source) throw new Error('OBS returned a scene item without a source name.');
      if (item.isGroup === true) await visit(source, true, visibleOnly, next);
      else if (item.sourceType === 'OBS_SOURCE_TYPE_SCENE') await visit(source, false, visibleOnly, next);
      else if (item.sourceType === 'OBS_SOURCE_TYPE_INPUT') {
        const kind = kinds.get(source);
        if (!kind) throw new Error(`OBS could not identify the source "${source}".`);
        if (visibleOnly) preview.set(source, kind); else live.add(source);
      } else throw new Error(`OBS could not identify the type of "${source}".`);
    }
  }
  await visit(expectedScene, false, true, new Set());
  // Include hidden Live sources too: an operator may reveal them while preparing Preview.
  await visit(programScene, false, false, new Set());
  const [finalStudio, finalScenes] = await Promise.all([call(target, 'GetStudioModeEnabled'), call(target, 'GetSceneList')]);
  if (session !== target || target.closed || target.revision !== revision || finalStudio.studioModeEnabled !== true ||
      text(finalScenes.currentPreviewSceneName) !== expectedScene || text(finalScenes.currentProgramSceneName) !== programScene) {
    throw new Error('OBS scenes or visibility changed while checking. Check OBS and try again.');
  }
  return { preview, live };
}

export async function restartObsPreview(value: unknown): Promise<ObsPreviewRestartResult> {
  const scene = text(value);
  if (!scene) throw new Error('Select a valid Preview scene.');
  if (restartingPreview) throw new Error('A Preview source restart is already in progress.');
  const target = connected();
  restartingPreview = true;
  const result: ObsPreviewRestartResult = { scene, restarted: [], skippedShared: [], unsupported: [], failed: [], stopped: null };
  try {
    const initial = await restartGraph(target, scene);
    for (const [name, kind] of initial.preview) {
      if (kind !== 'ffmpeg_source' && kind !== 'vlc_source' && kind !== 'browser_source') {
        result.unsupported.push(name);
        continue;
      }
      let graph: RestartGraph;
      try { graph = await restartGraph(target, scene); }
      catch (error) {
        result.stopped = error instanceof Error ? error.message : String(error);
        break;
      }
      if (graph.preview.get(name) !== kind) {
        result.stopped = 'The Preview sources changed. Check OBS and try again.';
        break;
      }
      if (graph.live.has(name)) { result.skippedShared.push(name); continue; }
      try {
        if (kind === 'browser_source') {
          await call(target, 'PressInputPropertiesButton', { inputName: name, propertyName: 'refreshnocache' });
        } else {
          await call(target, 'TriggerMediaInputAction', { inputName: name, mediaAction: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART' });
        }
        result.restarted.push(name);
      } catch (error) {
        result.failed.push({ name, reason: error instanceof Error ? error.message : String(error) });
        if (target.closed || session !== target) { result.stopped = 'OBS disconnected. Check the affected sources in OBS.'; break; }
      }
    }
    return result;
  } finally { restartingPreview = false; }
}

async function picture(target: Session, scene: string | null): Promise<string | null> {
  if (!scene) return null;
  const data = await call(target, 'GetSourceScreenshot', { sourceName: scene, imageFormat: 'jpg', imageWidth: 640, imageCompressionQuality: 60 });
  const match = typeof data.imageData === 'string' ? /^data:image\/jpe?g;base64,([A-Za-z0-9+/]+={0,2})$/.exec(data.imageData) : null;
  if (!match) throw new Error('OBS returned an unsupported picture.');
  return `data:image/jpeg;base64,${match[1]}`;
}

export async function obsPictures(): Promise<{ program: string | null; preview: string | null }> {
  if (capturing) throw new Error('An OBS picture is already loading.');
  capturing = true;
  try {
    const target = connected();
    const [program, preview] = await Promise.all([picture(target, state.programScene), picture(target, state.previewScene)]);
    return { program, preview };
  } finally { capturing = false; }
}

export async function obsHealth(): Promise<ObsHealth> {
  const target = connected();
  const [stream, record, stats] = await Promise.all([call(target, 'GetStreamStatus'), call(target, 'GetRecordStatus'), call(target, 'GetStats')]);
  const total = number(stream.outputTotalFrames);
  const skipped = number(stream.outputSkippedFrames);
  return {
    streamTimecode: stream.outputActive === true ? text(stream.outputTimecode) : null,
    streamDroppedPercent: stream.outputActive === true && total && skipped !== null ? skipped / total * 100 : null,
    recordTimecode: record.outputActive === true ? text(record.outputTimecode) : null,
    fps: number(stats.activeFps), cpu: number(stats.cpuUsage), diskFreeMb: number(stats.availableDiskSpace),
  };
}

function portOpen(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (open: boolean) => { socket.destroy(); resolve(open); };
    socket.setTimeout(400, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

function probe(host: string, port: number): Promise<ObsFound | null> {
  return new Promise((resolve) => {
    const socket = new WebSocket(`ws://${host}:${port}`);
    let settled = false;
    const done = (found: ObsFound | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.close(); } catch { /* The socket is already closed. */ }
      resolve(found);
    };
    const timer = setTimeout(() => done(null), 1500);
    socket.onerror = () => done(null);
    socket.onclose = () => done(null);
    socket.onmessage = (event: MessageEvent<unknown>) => {
      const message = parseMessage(event.data);
      done(message?.op === 0 && typeof message.d.rpcVersion === 'number' && typeof message.d.obsWebSocketVersion === 'string'
        ? { host, port, obsVersion: text(message.d.obsStudioVersion), needsPassword: message.d.authentication !== undefined } : null);
    };
  });
}

async function localConfiguredPort(): Promise<{ port: number | null; notice: string }> {
  const file = path.join(app.getPath('appData'), 'obs-studio', 'plugin_config', 'obs-websocket', 'config.json');
  let raw: string;
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile() || stat.size > 1024 * 1024) return { port: null, notice: 'Local OBS configuration is not a readable, supported file. Enter the port manually.' };
    raw = await fs.readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { port: null, notice: 'Local OBS configuration was not found. Enter the port manually if needed.' };
    return { port: null, notice: 'Local OBS configuration could not be read. Enter the port manually.' };
  }
  try {
    const config: unknown = JSON.parse(raw);
    if (!isRecord(config) || !validObsPort(config.server_port)) {
      return { port: null, notice: 'The local OBS port was not found in its configuration. Enter the port manually.' };
    }
    return { port: config.server_port, notice: 'Checked the local OBS configured port and the entered port.' };
  } catch {
    return { port: null, notice: 'Local OBS configuration is invalid. Enter the port manually.' };
  }
}

// Checks the local configured port and the entered port; LAN discovery uses only the entered port.
export async function findObs(port: unknown, addresses: string[] = remoteAddresses()): Promise<ObsDiscovery> {
  if (!validObsPort(port)) throw new Error('Enter a port from 1 to 65535. OBS normally uses 4455.');
  if (searching) throw new Error('Presenter is already looking for OBS.');
  searching = true;
  try {
    const own = new Set(addresses);
    const configured = await localConfiguredPort();
    const localPorts = [...new Set([configured.port, port].filter((value): value is number => value !== null))];
    const local = (await Promise.all(localPorts.map(async (candidate) =>
      await portOpen('127.0.0.1', candidate) ? probe('127.0.0.1', candidate) : null))).filter((item): item is ObsFound => item !== null);
    const networks = [...new Set(addresses.filter((item) => item !== '127.0.0.1' && !item.startsWith('169.254.'))
      .map((item) => item.slice(0, item.lastIndexOf('.'))))].slice(0, 4);
    const hosts = networks.flatMap((network) => Array.from({ length: 254 }, (_item, index) => `${network}.${index + 1}`)).filter((host) => !own.has(host));
    const found: ObsFound[] = local;
    let position = 0;
    await Promise.all(Array.from({ length: 64 }, async () => {
      while (position < hosts.length) {
        const host = hosts[position++];
        const item = await portOpen(host, port) ? await probe(host, port) : null;
        if (item) found.push(item);
      }
    }));
    return { found, localNotice: configured.notice };
  } finally { searching = false; }
}
