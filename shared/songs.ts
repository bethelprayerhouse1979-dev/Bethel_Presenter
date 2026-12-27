import { parseWebsiteSong, websiteSlides } from './songTransfer';
import type { WebsiteSong } from './songTransfer';

export interface SongSlide {
  kind: string;
  label: string;
  text: string;
}

export interface SongContent {
  title: string;
  titleTamil: string | null;
  author: string | null;
  copyright: string | null;
  slides: SongSlide[];
}

export interface SongIssue {
  id: string;
  label: string;
  slide: number;
  line: number;
  text: string;
  note: string;
  stale: boolean;
  checked: boolean;
}

export interface SongRecord {
  id: string;
  origin: 'local' | 'website';
  local: SongContent | null;
  website: { libraryId: string; base: WebsiteSong; incoming: WebsiteSong | null } | null;
  hidden: boolean;
  acknowledged: boolean;
  reviewed: boolean;
  issues: SongIssue[];
}

export interface SongLibrary {
  version: 1 | 3;
  generation: number;
  songs: SongRecord[];
  schedule: string[];
  savedSchedules?: SavedSchedule[];
}

export interface SavedSchedule {
  name: string;
  songs: { id: string; title: string }[];
}

export function scheduleNameKey(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface SongStage {
  token: string;
  intent: 'merge' | 'replace' | 'restore';
  source: string;
  date: string;
  count: number;
  summary: string;
}

export interface SongOperationResult {
  library: SongLibrary;
  message: string;
}

export interface SongHistoryItem {
  id: string;
  date: string;
  count: number;
}

export function songLiveError(slideCount: number): string | null {
  if (slideCount === 0) return 'This song has no displayable slides.';
  if (slideCount > 1000) return `This song has ${slideCount} slides. Live supports at most 1,000; shorten the song before sending it live.`;
  return null;
}

export function songContent(song: SongRecord): SongContent {
  if (song.local) return song.local;
  if (!song.website) throw new Error('Song has no content.');
  const base = song.website.base;
  return {
    title: base.title, titleTamil: base.titleTamil, author: base.author, copyright: base.copyright,
    slides: websiteSlides(base.sections).map((slide, index) => ({
      kind: slide.kind, label: slide.label || `Stanza ${index + 1}`, text: slide.text,
    })),
  };
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function fields(value: unknown, names: string[], label: string): Record<string, unknown> {
  if (!record(value) || names.some((name) => !(name in value)) || Object.keys(value).some((name) => !names.includes(name))) {
    throw new Error(`Invalid ${label}: missing or unsupported fields.`);
  }
  return value;
}

function text(value: unknown, label: string, limit: number, empty = false): string {
  if (typeof value !== 'string' || value.length > limit || (!empty && !value.trim())) throw new Error(`Invalid ${label}.`);
  return value;
}

function nullable(value: unknown, label: string, limit: number): string | null {
  return value === null ? null : text(value, label, limit, true);
}

function bool(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`Invalid ${label}.`);
  return value;
}

function content(value: unknown): SongContent {
  const item = fields(value, ['title', 'titleTamil', 'author', 'copyright', 'slides'], 'song content');
  if (!Array.isArray(item.slides) || !item.slides.length || item.slides.length > 1000) throw new Error('A song needs 1 to 1000 slides.');
  return {
    title: text(item.title, 'song title', 1000),
    titleTamil: nullable(item.titleTamil, 'Tamil title', 1000),
    author: nullable(item.author, 'author', 1000),
    copyright: nullable(item.copyright, 'copyright', 2000),
    slides: item.slides.map((entry: unknown) => {
      const slide = fields(entry, ['kind', 'label', 'text'], 'slide');
      return { kind: text(slide.kind, 'slide type', 100), label: text(slide.label, 'slide label', 500),
        text: text(slide.text, 'slide text', 100_000) };
    }),
  };
}

function issue(value: unknown): SongIssue {
  const item = fields(value, ['id', 'label', 'slide', 'line', 'text', 'note', 'stale', 'checked'], 'issue');
  if (typeof item.line !== 'number' || !Number.isSafeInteger(item.line) || item.line < 0 || item.line > 100_000 ||
      typeof item.slide !== 'number' || !Number.isSafeInteger(item.slide) || item.slide < 0 || item.slide > 1000) throw new Error('Invalid issue location.');
  return { id: text(item.id, 'issue ID', 200), label: text(item.label, 'issue label', 500),
    slide: item.slide, line: item.line, text: text(item.text, 'flagged line', 100_000), note: text(item.note, 'issue note', 1000, true),
    stale: bool(item.stale, 'issue location'), checked: bool(item.checked, 'issue status') };
}

export function parseSongLibrary(value: unknown): SongLibrary {
  if (record(value) && typeof value.version === 'number' && Number.isSafeInteger(value.version) && value.version !== 1 && value.version !== 3) {
    throw new Error(`Song library version ${value.version} is not supported by this Presenter. Use a compatible Presenter version.`);
  }
  const isV3 = record(value) && value.version === 3;
  const root = fields(value, isV3 ? ['version', 'generation', 'songs', 'schedule', 'savedSchedules'] : ['version', 'generation', 'songs', 'schedule'], 'song library');
  if ((root.version !== 1 && root.version !== 3) || typeof root.generation !== 'number' || !Number.isSafeInteger(root.generation) || root.generation < 0 ||
      !Array.isArray(root.songs) || root.songs.length > 100_000 || !Array.isArray(root.schedule)) throw new Error('Invalid song library.');
  const songs: SongRecord[] = root.songs.map((value: unknown) => {
    const item = fields(value, ['id', 'origin', 'local', 'website', 'hidden', 'acknowledged', 'reviewed', 'issues'], 'song');
    if ((item.origin !== 'local' && item.origin !== 'website') || !Array.isArray(item.issues) || item.issues.length > 10_000) {
      throw new Error('Invalid song origin or issues.');
    }
    const website = item.website === null ? null : fields(item.website, ['libraryId', 'base', 'incoming'], 'website song');
    const result: SongRecord = {
      id: text(item.id, 'song ID', 200), origin: item.origin,
      local: item.local === null ? null : content(item.local),
      website: website ? { libraryId: text(website.libraryId, 'website library ID', 200),
        base: parseWebsiteSong(website.base), incoming: website.incoming === null ? null : parseWebsiteSong(website.incoming) } : null,
      hidden: bool(item.hidden, 'hidden state'), acknowledged: bool(item.acknowledged, 'acknowledgement'),
      reviewed: bool(item.reviewed, 'review status'), issues: item.issues.map(issue),
    };
    if ((result.origin === 'local' && (!result.local || result.website || result.hidden)) ||
        (result.origin === 'website' && !result.website) ||
        (result.website?.incoming && (result.website.incoming.id !== result.website.base.id ||
          result.website.incoming.version <= result.website.base.version)) ||
        new Set(result.issues.map((entry) => entry.id)).size !== result.issues.length ||
        (result.reviewed && result.issues.some((entry) => !entry.checked))) throw new Error('Inconsistent song data.');
    const slides = songContent(result).slides;
    for (const entry of result.issues) {
      if (!entry.stale && (!slides[entry.slide] || slides[entry.slide].label !== entry.label ||
          slides[entry.slide].text.split(/\r\n|\r|\n/)[entry.line] !== entry.text)) throw new Error('A song issue has an invalid current location.');
    }
    return result;
  });
  const ids = new Set(songs.map((song) => song.id));
  const visibleIds = new Set(songs.filter((song) => !song.hidden).map((song) => song.id));
  const webIds = songs.filter((song) => song.website).map((song) => JSON.stringify([song.website!.libraryId, song.website!.base.id]));
  if (ids.size !== songs.length || new Set(webIds).size !== webIds.length) throw new Error('Duplicate song identity.');
  const schedule = root.schedule.map((id: unknown) => text(id, 'scheduled song ID', 200));
  if (new Set(schedule).size !== schedule.length || schedule.some((id) => !visibleIds.has(id))) throw new Error('Invalid song schedule.');
  if (root.version === 1) return { version: 1, generation: root.generation, songs, schedule };
  if (!Array.isArray(root.savedSchedules) || root.savedSchedules.length > 10_000) throw new Error('Invalid saved schedules.');
  const savedSchedules = root.savedSchedules.map((value: unknown) => {
    const saved = fields(value, ['name', 'songs'], 'saved schedule');
    const name = text(saved.name, 'schedule name', 80);
    if (name !== name.trim().replace(/\s+/g, ' ') || !Array.isArray(saved.songs) || saved.songs.length > 100_000) {
      throw new Error('Invalid saved schedule.');
    }
    const entries = saved.songs.map((entry: unknown) => {
      const item = fields(entry, ['id', 'title'], 'saved schedule song');
      return { id: text(item.id, 'saved song ID', 200), title: text(item.title, 'saved song title', 4096) };
    });
    if (new Set(entries.map((entry: { id: string }) => entry.id)).size !== entries.length) throw new Error('Duplicate song in saved schedule.');
    return { name, songs: entries };
  });
  if (new Set(savedSchedules.map((item: SavedSchedule) => scheduleNameKey(item.name))).size !== savedSchedules.length) throw new Error('Duplicate saved schedule name.');
  return { version: 3, generation: root.generation, songs, schedule, savedSchedules };
}
