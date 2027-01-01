import type { ProjectionState, ServiceSlot } from './display';
import { serviceSlots } from './display';

export type ServiceItem = { id: string; title: string } & (
  | { kind: 'song'; songId: string }
  | { kind: 'bible'; primaryId: string; secondaryId: string; book: number; chapter: number; verse: number; endVerse: number }
  | { kind: 'media'; mediaId: string }
  | { kind: 'shortcut'; slot: ServiceSlot }
  | { kind: 'announcement'; postId: string }
  | { kind: 'note' });

// "current" is the last item sent Live from the order. It stays put when something else is shown.
export interface ServiceOrder {
  version: 1;
  revision: number;
  items: ServiceItem[];
  current: string | null;
  notice: string | null;
}

export const serviceKinds: Record<ServiceItem['kind'], string> = {
  song: 'Song', bible: 'Bible', media: 'Media', shortcut: 'Shortcut', announcement: 'Announcement', note: 'Note',
};
export const maxServiceItems = 500;

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
function text(value: unknown, limit: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) throw new Error('Invalid service order item.');
  return value;
}
function whole(value: unknown, limit: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > limit) throw new Error('Invalid service order item.');
  return value;
}

function parseItem(value: unknown): ServiceItem {
  if (!record(value)) throw new Error('Invalid service order item.');
  const base = { id: text(value.id, 100), title: text(value.title, 1000) };
  if (value.kind === 'song') return { ...base, kind: 'song', songId: text(value.songId, 200) };
  if (value.kind === 'media') return { ...base, kind: 'media', mediaId: text(value.mediaId, 200) };
  if (value.kind === 'announcement') return { ...base, kind: 'announcement', postId: text(value.postId, 200) };
  if (value.kind === 'note') return { ...base, kind: 'note' };
  if (value.kind === 'shortcut') {
    const slot = serviceSlots.find((entry) => entry === value.slot);
    if (!slot) throw new Error('Invalid service order shortcut.');
    return { ...base, kind: 'shortcut', slot };
  }
  if (value.kind === 'bible') {
    const verse = whole(value.verse, 1000), endVerse = whole(value.endVerse, 1000);
    if (endVerse < verse) throw new Error('Invalid service order passage.');
    return { ...base, kind: 'bible', primaryId: text(value.primaryId, 100), secondaryId: text(value.secondaryId, 100),
      book: whole(value.book, 200), chapter: whole(value.chapter, 1000), verse, endVerse };
  }
  throw new Error('Unsupported service order item.');
}

export function parseServiceItems(value: unknown): ServiceItem[] {
  if (!Array.isArray(value)) throw new Error('Invalid service order.');
  if (value.length > maxServiceItems) throw new Error(`A service order can hold at most ${maxServiceItems} items.`);
  const items = value.map(parseItem);
  if (new Set(items.map((item) => item.id)).size !== items.length) throw new Error('The service order repeats an item identity.');
  return items;
}

// Notes are reminders with nothing to show, so Next steps over them.
export function nextServiceItem(items: ServiceItem[], current: string | null): ServiceItem | null {
  return items.slice(items.findIndex((item) => item.id === current) + 1).find((item) => item.kind !== 'note') ?? null;
}

export function serviceItemShowing(item: ServiceItem, projection: ProjectionState | null, assignments: Partial<Record<ServiceSlot, string | null>>): boolean {
  if (projection?.status !== 'live') return false;
  if (item.kind === 'song') return projection.song?.id === item.songId;
  if (item.kind === 'media') return projection.media?.id === item.mediaId;
  if (item.kind === 'shortcut') return Boolean(projection.media && projection.media.id === assignments[item.slot]);
  if (item.kind === 'announcement') return projection.announcement?.postId === item.postId;
  if (item.kind === 'note') return false;
  const at = projection.bible?.location;
  return Boolean(at && at.book === item.book && at.chapter === item.chapter && at.verse >= item.verse && at.verse <= item.endVerse);
}
