import { BrowserWindow, screen } from 'electron';
import { randomUUID } from 'node:crypto';
import fs = require('node:fs/promises');
import path = require('node:path');
import { pathToFileURL } from 'node:url';
import { isStageCorner, isStageLayout, isStageMinutes, isStageNext, isStageOutput, isStagePlacement, isTimerMode, stageDisplay, stageMessageLimit, stageView } from '../shared/stage';
import type { StageSnapshot, StageState, StageStart, StageTimer, StageTimerMode, StageView } from '../shared/stage';
import type { ProjectionState } from '../shared/display';
import { getBibleLibrary, getBibleVerses } from './bible.cjs';

const holdFor = 10_000;
const session = randomUUID();
const dist = path.join(__dirname, '..', '..', 'dist');
let state: StageState = { enabled: false, output: 'link', displayId: null, next: 'stanza', layout: 'words', corner: 'timer', placement: 'bar', message: '', timer: newTimer('down', 30), notice: null };
let window: BrowserWindow | null = null;
let changing = false;
let epoch = 0;
let count = 0;
let getProjection: () => ProjectionState | null = () => null;
let notify: (state: StageState) => void = () => {};
let view: StageView = stageView(state, null);
let viewKey = JSON.stringify(view);
const waiters = new Set<() => void>();
let bibleKey = '';
let bibleRevision = 0;
let bibleNext: StageView['next'] = null;

function newTimer(mode: StageTimerMode, minutes: number): StageTimer { return { mode, seconds: minutes * 60, startedAt: null, elapsed: 0 }; }
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const revision = () => `${session}-${count}`;

export function initializeStage(projection: () => ProjectionState, onChange: (state: StageState) => void): void {
  getProjection = projection; notify = onChange;
}
export function getStage(): StageState { return state; }
export function stageChanging(): boolean { return changing; }
export function stageSnapshot(): StageSnapshot { return { revision: revision(), now: Date.now(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, view }; }
export function isStageWindow(sender: Electron.WebContents): boolean { return window !== null && !window.isDestroyed() && window.webContents === sender; }

export function wakeStage(): void { for (const wake of [...waiters]) wake(); }

// Phones ask with the revision they already show. The answer waits for a change, so typing appears at once.
export function waitForStage(known: string, onClosed: (callback: () => void) => void): Promise<void> {
  if (known !== revision()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); waiters.delete(done); resolve(); };
    const timer = setTimeout(done, holdFor);
    waiters.add(done); onClosed(done);
  });
}

// Called for every Live change; sends nothing when the stage would look the same.
export function refreshStage(): void {
  const projection = getProjection();
  const bible = state.enabled && projection?.status === 'live' ? projection.bible : null;
  const keyForBible = bible?.location ? JSON.stringify([bible.location, bible.primaryId, bible.secondaryId, bible.verseRole, bible.reference]) : '';
  if (keyForBible !== bibleKey) {
    bibleKey = keyForBible;
    const request = ++bibleRevision;
    bibleNext = null;
    if (bible?.location && keyForBible) {
      const { book, chapter, verse } = bible.location;
      void (async () => {
        const library = await getBibleLibrary();
        if (!library.ready || library.primaryId !== bible.primaryId || library.secondaryId !== bible.secondaryId) throw new Error('Bible settings changed.');
        const following = (await getBibleVerses(book, chapter)).find((item) => item.number > verse);
        const text = following ? (bible.verseRole === 'secondary' ? following.secondary : following.primary) : null;
        if (following && !text) throw new Error('Next verse is unavailable.');
        return following ? { kind: 'line' as const, label: bible.reference.replace(/(\d+):(\d+)(?=\s*(?:\/|$))/g, `$1:${following.number}`), text: text!.split(/\r?\n/)[0] }
          : { kind: 'line' as const, label: 'End of chapter', text: '' };
      })().then((next) => {
        if (bibleRevision !== request) return;
        bibleNext = next;
        refreshStage();
      }).catch((error: unknown) => {
        if (bibleRevision !== request) return;
        console.error('Stage next Bible verse could not be loaded:', error);
        bibleNext = { kind: 'line', label: 'Next verse unavailable', text: '' };
        refreshStage();
      });
    }
  }
  view = stageView(state, projection, bibleNext);
  const key = JSON.stringify(view);
  if (key === viewKey) return;
  viewKey = key; count += 1;
  if (window && !window.isDestroyed()) window.webContents.send('stage:view-changed', stageSnapshot());
  wakeStage();
}

export function invalidateStageBible(): void {
  bibleKey = '';
  bibleRevision += 1;
  bibleNext = null;
  refreshStage();
}

function update(next: Partial<StageState>): StageState {
  state = { ...state, ...next };
  refreshStage(); notify(state);
  return state;
}

function closeWindow(target: BrowserWindow | null): void {
  if (target && !target.isDestroyed()) { target.hide(); target.destroy(); }
}

function screenLost(target: BrowserWindow, reason: string): void {
  if (window !== target) return;
  window = null; closeWindow(target);
  update({ output: 'link', displayId: null, notice: `${reason} Stage view continues on the link only.` });
}

export function stageDisplayRemoved(displayId: number): void {
  if (window && state.displayId === displayId) screenLost(window, 'The stage screen disconnected.');
}

export function reconcileStageDisplay(): void {
  if (window && state.displayId === screen.getPrimaryDisplay().id) {
    screenLost(window, 'The stage screen became the primary controls screen.');
  }
}

async function openWindow(display: Electron.Display): Promise<BrowserWindow> {
  const next = new BrowserWindow({
    ...display.bounds, title: 'Bethel Presenter Stage view', fullscreen: true, frame: false, show: false, backgroundColor: '#000000',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  next.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  next.webContents.on('will-navigate', (event) => event.preventDefault());
  next.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') { event.preventDefault(); screenLost(next, 'The stage screen was closed with Escape.'); }
  });
  next.webContents.on('render-process-gone', () => screenLost(next, 'The stage screen failed.'));
  next.on('closed', () => screenLost(next, 'The stage screen was closed.'));
  try {
    await next.loadFile(path.join(dist, 'stageview.html'));
    // The build gives font files changing names, so the page cannot name them itself.
    const assets = await fs.readdir(path.join(dist, 'assets'));
    const face = (family: string, prefix: string) => {
      const file = assets.find((name) => name.startsWith(prefix) && name.endsWith('.ttf'));
      return file ? `@font-face{font-family:"${family}";font-weight:400 700;src:url("${pathToFileURL(path.join(dist, 'assets', file)).href}")}` : '';
    };
    await next.webContents.insertCSS(face('Stage Inter', 'Inter-Variable-') + face('Stage Tamil', 'NotoSansTamil-Variable-'));
    if (!screen.getAllDisplays().some((item) => item.id === display.id)) throw new Error('The stage screen disconnected before it was ready.');
    return next;
  } catch (error) { closeWindow(next); throw error; }
}

function parseStart(value: unknown): StageStart {
  if (!isRecord(value) || Object.keys(value).length !== 4 || !isStageOutput(value.output) || !isStageNext(value.next) ||
      !isTimerMode(value.mode) || !isStageMinutes(value.minutes)) throw new Error('Choose a valid Stage view setting.');
  return { output: value.output, next: value.next, mode: value.mode, minutes: value.minutes };
}

export async function startStage(value: unknown, projectorDisplayId: number | null): Promise<StageState> {
  const options = parseStart(value);
  if (changing) throw new Error('Stage view is changing. Try again.');
  const display = options.output === 'link' ? null : stageDisplay(screen.getAllDisplays(), screen.getPrimaryDisplay().id, options.output);
  if (options.output !== 'link' && !display) {
    throw new Error(`The ${options.output} screen is not connected. Connect it and set the computer to extend its screens, not duplicate them.`);
  }
  if (display && display.id === projectorDisplayId) throw new Error('The projector is using that screen. Choose another screen or use the link only.');
  changing = true;
  const started = ++epoch;
  try {
    const reuse = display !== null && window !== null && state.displayId === display.id;
    const opened = reuse ? window : display ? await openWindow(display) : null;
    if (started !== epoch) { closeWindow(opened); throw new Error('Stage view was turned off.'); }
    const previous = window;
    window = opened;
    if (previous !== opened) closeWindow(previous);
    update({ enabled: true, output: options.output, displayId: display?.id ?? null, next: options.next, notice: null,
      ...(state.enabled ? {} : { message: '', timer: newTimer(options.mode, options.minutes) }) });
    // Shown without focus, so typing on the PC is not interrupted.
    if (opened && !reuse) {
      // The page asked for its content before this window was accepted, and an unchanged view is not sent again.
      opened.webContents.send('stage:view-changed', stageSnapshot());
      opened.showInactive();
    }
    return state;
  } finally { changing = false; }
}

export function stopStage(): StageState {
  epoch += 1;
  const previous = window;
  window = null; closeWindow(previous);
  return update({ enabled: false, displayId: null, message: '', timer: { ...state.timer, startedAt: null, elapsed: 0 }, notice: null });
}

function requireEnabled(): void { if (!state.enabled) throw new Error('Turn on Stage view on the Home page first.'); }

export function setStageNext(value: unknown): StageState {
  requireEnabled();
  if (!isStageNext(value)) throw new Error('Choose the next stanza or its first line.');
  return update({ next: value });
}

export function setStageLayout(value: unknown): StageState {
  requireEnabled();
  if (!isRecord(value) || Object.keys(value).length !== 3 || !isStageLayout(value.layout) ||
      !isStageCorner(value.corner) || !isStagePlacement(value.placement)) throw new Error('Choose valid Stage display settings.');
  return update({ layout: value.layout, corner: value.corner, placement: value.placement });
}

export function setStageMessage(value: unknown): StageState {
  requireEnabled();
  if (typeof value !== 'string' || value.length > stageMessageLimit) throw new Error(`Keep the stage message to ${stageMessageLimit} characters.`);
  return update({ message: value.replace(/[\u0000-\u001f\u007f]+/g, ' ') });
}

export function changeStageTimer(value: unknown): StageState {
  requireEnabled();
  const { timer } = state;
  const now = Date.now();
  if (isRecord(value)) {
    if (value.action === 'start') return timer.startedAt === null ? update({ timer: { ...timer, startedAt: now } }) : state;
    if (value.action === 'pause') return timer.startedAt === null ? state
      : update({ timer: { ...timer, startedAt: null, elapsed: timer.elapsed + Math.max(0, now - timer.startedAt) } });
    if (value.action === 'reset') return update({ timer: { ...timer, startedAt: null, elapsed: 0 } });
    if (value.action === 'set' && isTimerMode(value.mode) && isStageMinutes(value.minutes)) {
      if (timer.startedAt !== null) throw new Error('Pause the timer before changing it.');
      return update({ timer: newTimer(value.mode, value.minutes) });
    }
  }
  throw new Error('Enter 1 to 600 whole minutes.');
}
