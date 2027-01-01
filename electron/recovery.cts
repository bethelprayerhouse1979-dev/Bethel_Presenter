import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import fs = require('node:fs/promises');
import path = require('node:path');
import { renameWithRetry } from './atomicRename.cjs';
import { parseAnnouncementLive } from '../shared/announcementPresentation';
import { parseBibleSlide, parseSongLive } from '../shared/liveContent';
import type { MediaItem, ProjectionContent, ProjectionState, RecoveryOffer } from '../shared/display';

// Last output, kept on disk while output is running. Stopping output removes it, so a file found at startup means
// Presenter ended while something was on screen. It is only ever offered, never shown by itself.
export interface SavedOutput { savedAt: number; status: 'live' | 'blank'; displayId: number | null; content: ProjectionContent }
const file = () => path.join(app.getPath('userData'), 'last-output.json');
const keptFor = 12 * 60 * 60_000;

let last: SavedOutput | null = null;
let offer: SavedOutput | null = null;
let waiting: { data: string | null } | null = null;
let writer: Promise<void> | null = null;
let notify: () => void = () => {};

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

function mediaReference(value: unknown): MediaItem {
  if (!record(value) || typeof value.id !== 'string' || !value.id || value.id.length > 200 || typeof value.name !== 'string' ||
      (value.type !== 'image' && value.type !== 'video')) throw new Error('Invalid saved media.');
  return { id: value.id, name: value.name, type: value.type, loop: value.loop === true, bundled: value.bundled === true };
}

function parseContent(value: unknown): ProjectionContent {
  if (!record(value)) throw new Error('Invalid saved output.');
  if (value.kind === 'text' && typeof value.text === 'string' && value.text.trim() && value.text.length <= 200) return { kind: 'text', text: value.text };
  if (value.kind === 'announcement') return { kind: 'announcement', announcement: parseAnnouncementLive(value.announcement) };
  if (value.kind === 'media') return { kind: 'media', media: mediaReference(value.media) };
  const background = value.background === null ? null : mediaReference(value.background);
  const backgroundColor = value.backgroundColor === 'cream' || value.backgroundColor === 'wine' ? value.backgroundColor : 'black';
  if (value.kind === 'bible') return { kind: 'bible', bible: parseBibleSlide(value.bible), background, backgroundColor };
  // The logo is taken from the current settings when the song is restored.
  if (value.kind === 'song') return { kind: 'song', song: parseSongLive(value.song), background, backgroundColor, logo: { style: 'none', position: 'top-right', onMedia: false } };
  throw new Error('Invalid saved output.');
}

export async function initializeRecovery(): Promise<void> {
  let contents: string;
  try { contents = await fs.readFile(file(), 'utf8'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('The last output could not be read.');
    return;
  }
  try {
    const value: unknown = JSON.parse(contents);
    if (!record(value) || value.version !== 1 || typeof value.savedAt !== 'number' || (value.status !== 'live' && value.status !== 'blank') ||
        (value.displayId !== null && typeof value.displayId !== 'number')) throw new Error('Invalid saved output.');
    const age = Date.now() - value.savedAt;
    if (age < 0 || age > keptFor) { write(null); return; }
    offer = { savedAt: value.savedAt, status: value.status, displayId: value.displayId, content: parseContent(value.content) };
  } catch {
    console.error('The last output could not be understood and is not offered.');
    write(null);
  }
}

export function observeRecovery(onChange: () => void): void { notify = onChange; }

// Only the newest state matters, so changes made during a write replace each other.
function write(data: string | null): void {
  waiting = { data };
  writer ??= (async () => {
    while (waiting) {
      const { data: next } = waiting;
      waiting = null;
      const temporary = `${file()}.${randomUUID()}.tmp`;
      try {
        if (next === null) { await fs.rm(file(), { force: true }); continue; }
        const handle = await fs.open(temporary, 'wx');
        try { await handle.writeFile(next, 'utf8'); await handle.sync(); } finally { await handle.close(); }
        await renameWithRetry(temporary, file());
      } catch (error) {
        console.error('The last output could not be saved for recovery:', error);
        await fs.rm(temporary, { force: true }).catch(() => undefined);
      }
    }
  })().finally(() => { writer = null; if (waiting) write(waiting.data); });
}

export async function flushRecovery(): Promise<void> { while (writer) await writer; }

export function recordOutput(state: ProjectionState): void {
  // Nothing has been sent yet, so an earlier offer stays available.
  if (state.status === 'stopped' || !state.pending) return;
  if (last && last.status === state.status && last.displayId === state.displayId && last.content === state.pending) return;
  last = { savedAt: Date.now(), status: state.status, displayId: state.displayId, content: state.pending };
  write(JSON.stringify({ version: 1, ...last }));
  if (offer) { offer = null; notify(); }
}

// Output ended without anyone asking for it. What was on screen is offered back.
export function outputLost(): void {
  if (!last) return;
  offer = last;
  last = null;
  notify();
}

export function forgetOutput(): void {
  last = null;
  write(null);
  if (offer) { offer = null; notify(); }
}

export function savedOutput(): SavedOutput | null { return offer; }

function describe(content: ProjectionContent): string {
  if (content.kind === 'song') return `${content.song.title} · ${content.song.slides[content.song.index].label || `Slide ${content.song.index + 1}`}`;
  if (content.kind === 'bible') return content.bible.reference;
  if (content.kind === 'media') return content.media.name;
  if (content.kind === 'announcement') return content.announcement.title || 'Announcement';
  return content.text;
}

export function recoveryOffer(displays: { id: number; label: string }[]): RecoveryOffer | null {
  if (!offer) return null;
  const { displayId } = offer;
  const screen = displays.find((item) => item.id === displayId);
  return { savedAt: offer.savedAt, status: offer.status, title: describe(offer.content), screen: displayId === null ? 'none' : screen ? 'connected' : 'missing',
    screenLabel: screen?.label ?? null };
}
