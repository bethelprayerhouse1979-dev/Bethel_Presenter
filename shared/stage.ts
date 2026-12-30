import type { ProjectionState } from './display';

export type StageOutput = 'link' | 'second' | 'third';
export type StageNext = 'stanza' | 'line';
export type StageTimerMode = 'down' | 'up';
export type StageLayout = 'words' | 'timer' | 'clock';
export type StageCorner = 'timer' | 'clock' | 'none';
export type StagePlacement = 'bar' | 'overlay';
export interface StageTimer { mode: StageTimerMode; seconds: number; startedAt: number | null; elapsed: number }
export interface StageState {
  enabled: boolean;
  output: StageOutput;
  displayId: number | null;
  next: StageNext;
  layout: StageLayout;
  corner: StageCorner;
  placement: StagePlacement;
  message: string;
  timer: StageTimer;
  notice: string | null;
}
export interface StageView {
  enabled: boolean;
  text: string | null;
  reference: string | null;
  media: string | null;
  next: { kind: StageNext; label: string; text: string } | null;
  message: string;
  timer: StageTimer;
  layout: StageLayout;
  corner: StageCorner;
  placement: StagePlacement;
}
export interface StageSnapshot { revision: string; now: number; timeZone: string; view: StageView }
export interface StageStart { output: StageOutput; next: StageNext; mode: StageTimerMode; minutes: number }
export type StageTimerAction = { action: 'start' | 'pause' | 'reset' } | { action: 'set'; mode: StageTimerMode; minutes: number };

export const stageMessageLimit = 200;
export const stageMinutesLimit = 600;
export const isStageOutput = (value: unknown): value is StageOutput => value === 'link' || value === 'second' || value === 'third';
export const isStageNext = (value: unknown): value is StageNext => value === 'stanza' || value === 'line';
export const isTimerMode = (value: unknown): value is StageTimerMode => value === 'down' || value === 'up';
export const isStageLayout = (value: unknown): value is StageLayout => value === 'words' || value === 'timer' || value === 'clock';
export const isStageCorner = (value: unknown): value is StageCorner => value === 'timer' || value === 'clock' || value === 'none';
export const isStagePlacement = (value: unknown): value is StagePlacement => value === 'bar' || value === 'overlay';
export const isStageMinutes = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= stageMinutesLimit;

// "Second" and "third" count the screens beside the one with the controls, in the order the computer lists them.
export function stageDisplay<T extends { id: number }>(displays: T[], primaryId: number, output: StageOutput): T | null {
  if (output === 'link') return null;
  return displays.filter((display) => display.id !== primaryId)[output === 'second' ? 0 : 1] ?? null;
}

export function stageView(state: StageState, projection: ProjectionState | null, bibleNext: StageView['next'] = null): StageView {
  const live = state.enabled && projection?.status === 'live' ? projection : null;
  const song = live?.song ?? null;
  const following = song?.slides[song.index + 1];
  const nextText = following ? state.next === 'line' ? following.text.split('\n').map((line) => line.trim()).find(Boolean) ?? '' : following.text : '';
  return {
    enabled: state.enabled,
    text: song ? song.slides[song.index].text : live?.bible?.text ?? live?.text ?? null,
    reference: live?.bible?.reference ?? null,
    media: live?.media?.name ?? null,
    next: song ? { kind: following ? state.next : 'line', label: following ? following.label : 'End', text: nextText } : live?.bible ? bibleNext : null,
    message: state.enabled ? state.message : '',
    timer: state.timer,
    layout: state.layout, corner: state.corner, placement: state.placement,
  };
}

export function stageTimerText(timer: StageTimer, now: number): string {
  const elapsed = timer.elapsed + (timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt));
  const value = timer.mode === 'down' ? Math.ceil((timer.seconds * 1000 - elapsed) / 1000) : Math.floor(elapsed / 1000);
  const total = Math.abs(value);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  return `${value < 0 ? '-' : ''}${hours ? `${hours}:${String(minutes).padStart(2, '0')}` : minutes}:${String(total % 60).padStart(2, '0')}`;
}
