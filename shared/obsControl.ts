export type ObsConnection = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
export type ObsOutputPhase = 'stopped' | 'starting' | 'active' | 'reconnecting' | 'paused' | 'stopping';

export interface ObsAudioInput {
  name: string;
  muted: boolean;
  volumeDb: number;
}

export interface ObsSceneItem {
  id: number;
  name: string;
  enabled: boolean;
}

export interface ObsControlState {
  connection: ObsConnection;
  host: string;
  port: number;
  autoConnect: boolean;
  passwordSaved: boolean;
  error: string | null;
  notice: string | null;
  obsVersion: string | null;
  scenes: string[];
  programScene: string | null;
  previewScene: string | null;
  studioMode: boolean;
  transitions: string[];
  transition: string | null;
  transitionDuration: number | null;
  stream: ObsOutputPhase;
  record: ObsOutputPhase;
  virtualCamera: ObsOutputPhase | null;
  audio: ObsAudioInput[];
  itemsScene: string | null;
  items: ObsSceneItem[];
}

export interface ObsFound {
  host: string;
  port: number;
  obsVersion: string | null;
  needsPassword: boolean;
}

export interface ObsDiscovery {
  found: ObsFound[];
  localNotice: string;
}

export interface ObsConnectRequest {
  host: string;
  port: number;
  password: string | null;
  savePassword: boolean;
  autoConnect: boolean;
}

export interface ObsHealth {
  streamTimecode: string | null;
  streamDroppedPercent: number | null;
  recordTimecode: string | null;
  fps: number | null;
  cpu: number | null;
  diskFreeMb: number | null;
}

export interface ObsPreviewRestartResult {
  scene: string;
  restarted: string[];
  skippedShared: string[];
  unsupported: string[];
  failed: { name: string; reason: string }[];
  stopped: string | null;
}

export type ObsAction =
  | { kind: 'scene'; target: 'program' | 'preview'; scene: string }
  | { kind: 'studio-mode'; enabled: boolean }
  | { kind: 'transition' }
  | { kind: 'select-transition'; name: string }
  | { kind: 'transition-duration'; milliseconds: number }
  | { kind: 'stream'; active: boolean }
  | { kind: 'record'; active: boolean }
  | { kind: 'record-pause'; paused: boolean }
  | { kind: 'virtual-camera'; active: boolean }
  | { kind: 'mute'; input: string; muted: boolean }
  | { kind: 'volume'; input: string; db: number }
  | { kind: 'scene-item'; scene: string; id: number; enabled: boolean };

export const defaultObsPort = 4455;
export const silentDb = -100;

export function emptyObsDetails(): Pick<ObsControlState, 'obsVersion' | 'scenes' | 'programScene' | 'previewScene' | 'studioMode' |
  'transitions' | 'transition' | 'transitionDuration' | 'stream' | 'record' | 'virtualCamera' | 'audio' | 'itemsScene' | 'items'> {
  return { obsVersion: null, scenes: [], programScene: null, previewScene: null, studioMode: false,
    transitions: [], transition: null, transitionDuration: null, stream: 'stopped', record: 'stopped', virtualCamera: null,
    audio: [], itemsScene: null, items: [] };
}

export function validObsHost(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 253 &&
    /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*$/.test(value);
}

export function validObsPort(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 65535;
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const name = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 1000;

export function parseObsAction(value: unknown): ObsAction {
  const only = (count: number) => record(value) && Object.keys(value).length === count;
  if (record(value)) {
    const { kind } = value;
    if (kind === 'scene' && only(3) && (value.target === 'program' || value.target === 'preview') && name(value.scene)) {
      return { kind, target: value.target, scene: value.scene };
    }
    if (kind === 'studio-mode' && only(2) && typeof value.enabled === 'boolean') return { kind, enabled: value.enabled };
    if (kind === 'transition' && only(1)) return { kind };
    if (kind === 'select-transition' && only(2) && name(value.name)) return { kind, name: value.name };
    if (kind === 'transition-duration' && only(2) && typeof value.milliseconds === 'number' &&
        Number.isSafeInteger(value.milliseconds) && value.milliseconds >= 50 && value.milliseconds <= 20_000) {
      return { kind, milliseconds: value.milliseconds };
    }
    if ((kind === 'stream' || kind === 'record' || kind === 'virtual-camera') && only(2) && typeof value.active === 'boolean') {
      return { kind, active: value.active };
    }
    if (kind === 'record-pause' && only(2) && typeof value.paused === 'boolean') return { kind, paused: value.paused };
    if (kind === 'mute' && only(3) && name(value.input) && typeof value.muted === 'boolean') {
      return { kind, input: value.input, muted: value.muted };
    }
    if (kind === 'volume' && only(3) && name(value.input) && typeof value.db === 'number' && Number.isFinite(value.db) &&
        value.db >= silentDb && value.db <= 26) return { kind, input: value.input, db: value.db };
    if (kind === 'scene-item' && only(4) && name(value.scene) && typeof value.id === 'number' &&
        Number.isSafeInteger(value.id) && value.id >= 0 && typeof value.enabled === 'boolean') {
      return { kind, scene: value.scene, id: value.id, enabled: value.enabled };
    }
  }
  throw new Error('Invalid OBS action.');
}
