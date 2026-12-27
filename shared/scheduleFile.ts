import { songContent } from './songs';
import type { SongLibrary, SongRecord } from './songs';

export type ScheduleReference =
  | { kind: 'local'; id: string; title: string }
  | { kind: 'website'; libraryId: string; songId: string; title: string };

export interface ScheduleFile {
  format: 'bethel-presenter-schedule';
  version: 1;
  songs: ScheduleReference[];
}

export interface SchedulePreview {
  token: string;
  source: string;
  songs: { title: string; status: 'available' | 'missing' | 'hidden' }[];
}

function object(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid schedule file.');
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== keys.length || keys.some((key) => !(key in record))) throw new Error('Invalid or unsupported schedule fields.');
  return record;
}

function text(value: unknown, maximum: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum) throw new Error('Invalid schedule song identity or title.');
  return value;
}

function key(song: ScheduleReference): string {
  return JSON.stringify(song.kind === 'local' ? [song.kind, song.id] : [song.kind, song.libraryId, song.songId]);
}

export function parseScheduleFile(value: unknown): ScheduleFile {
  const root = object(value, ['format', 'version', 'songs']);
  if (root.format !== 'bethel-presenter-schedule' || root.version !== 1 || !Array.isArray(root.songs) || root.songs.length > 100_000) {
    throw new Error('Unsupported or invalid schedule file.');
  }
  const songs = root.songs.map((item: unknown): ScheduleReference => {
    if (!item || typeof item !== 'object' || !('kind' in item)) throw new Error('Invalid schedule song.');
    if (item.kind === 'local') {
      const entry = object(item, ['kind', 'id', 'title']);
      return { kind: 'local', id: text(entry.id, 200), title: text(entry.title, 4096) };
    }
    if (item.kind === 'website') {
      const entry = object(item, ['kind', 'libraryId', 'songId', 'title']);
      return { kind: 'website', libraryId: text(entry.libraryId, 200), songId: text(entry.songId, 200), title: text(entry.title, 4096) };
    }
    throw new Error('Unsupported schedule song identity.');
  });
  if (new Set(songs.map(key)).size !== songs.length) throw new Error('The schedule contains duplicate songs.');
  return { format: 'bethel-presenter-schedule', version: 1, songs };
}

export function scheduleFromLibrary(library: SongLibrary): ScheduleFile {
  const byId = new Map(library.songs.map((song) => [song.id, song]));
  const songs = library.schedule.map((id): ScheduleReference => {
    const song = byId.get(id);
    if (!song || song.hidden) throw new Error('A scheduled song is unavailable. Reload before saving.');
    const title = songContent(song).title;
    return song.website
      ? { kind: 'website', libraryId: song.website.libraryId, songId: song.website.base.id, title }
      : { kind: 'local', id: song.id, title };
  });
  return parseScheduleFile({ format: 'bethel-presenter-schedule', version: 1, songs });
}

export function resolveSchedule(file: ScheduleFile, library: SongLibrary): { song: SongRecord | undefined; reference: ScheduleReference }[] {
  const byLocal = new Map(library.songs.filter((song) => song.origin === 'local').map((song) => [song.id, song]));
  const byWebsite = new Map(library.songs.filter((song) => song.website).map((song) =>
    [JSON.stringify([song.website!.libraryId, song.website!.base.id]), song]));
  return file.songs.map((reference) => ({
    reference,
    song: reference.kind === 'local' ? byLocal.get(reference.id) : byWebsite.get(JSON.stringify([reference.libraryId, reference.songId])),
  }));
}
