/** Presenter-side website snapshot format; website interoperability is not yet established. */
export type WebsiteSectionKind = 'verse' | 'chorus' | 'pre-chorus' | 'bridge' | 'other' | 'unclassified';

export interface WebsiteSection {
  kind: WebsiteSectionKind;
  label: string | null;
  text: string;
}

export interface WebsiteSong {
  id: string;
  version: number;
  revision: string | null;
  title: string;
  titleTamil: string | null;
  author: string | null;
  copyright: string | null;
  publicationStatus?: 'published' | 'unpublished' | 'unknown';
  sourceStatus?: 'published' | 'needs_review' | 'conflict';
  reviewStatus: 'reviewed' | 'unverified';
  warnings: { code: string }[];
  sections: WebsiteSection[];
}

export interface WebsiteSnapshot {
  format: 'bethel-presenter-songs';
  version: 1;
  intent: 'website-full-snapshot';
  libraryId: string;
  snapshotId: string;
  exportedAt: string;
  songCount: number;
  songs: WebsiteSong[];
}

export interface WebsiteSlide {
  sectionIndex: number;
  kind: WebsiteSectionKind;
  label: string | null;
  start: number;
  end: number;
  text: string;
}

export interface WebsiteEntry {
  libraryId: string;
  base: WebsiteSong;
  // The local override and incoming version remain separate from the base.
  localOverride: { title: string; slides: { kind: string; label: string; text: string }[] } | null;
  incoming: WebsiteSong | null;
  hidden: boolean;
}

export interface MergeResult {
  entries: WebsiteEntry[];
  added: number;
  updated: number;
  conflicts: number;
  skipped: { id: string; reason: 'older' | 'inconsistent' }[];
}

const sectionKinds = new Set<WebsiteSectionKind>(['verse', 'chorus', 'pre-chorus', 'bridge', 'other', 'unclassified']);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function object(value: unknown, keys: string[], context: string): Record<string, unknown> {
  if (!isRecord(value) || Object.keys(value).some((key) => !keys.includes(key)) ||
      keys.some((key) => !Object.prototype.hasOwnProperty.call(value, key))) {
    throw new Error(`${context} has missing or unsupported fields.`);
  }
  return value;
}

function string(value: unknown, context: string, maximum: number, allowEmpty = false): string {
  if (typeof value !== 'string' || value.length > maximum || (!allowEmpty && !value.trim())) {
    throw new Error(`${context} is invalid.`);
  }
  return value;
}

function nullableString(value: unknown, context: string, maximum: number): string | null {
  return value === null ? null : string(value, context, maximum, true);
}

function parseSection(value: unknown): WebsiteSection {
  const section = object(value, ['kind', 'label', 'text'], 'Section');
  if (typeof section.kind !== 'string' || !sectionKinds.has(section.kind as WebsiteSectionKind)) {
    throw new Error('Unsupported website section kind.');
  }
  return {
    kind: section.kind as WebsiteSectionKind,
    label: nullableString(section.label, 'Section label', 512),
    text: string(section.text, 'Section text', 100_000, true),
  };
}

export function parseWebsiteSong(value: unknown): WebsiteSong {
  if (!isRecord(value)) throw new Error('Song has missing or unsupported fields.');
  const keys = ['id', 'version', 'revision', 'title', 'titleTamil', 'author', 'copyright',
    'reviewStatus', 'warnings', 'sections', 'publicationStatus', 'sourceStatus'];
  if (Object.keys(value).some((key) => !keys.includes(key)) ||
      keys.slice(0, -2).some((key) => !Object.prototype.hasOwnProperty.call(value, key))) {
    throw new Error('Song has missing or unsupported fields.');
  }
  const song = value;
  const publicationStatus = song.publicationStatus === undefined ? 'unknown' : song.publicationStatus;
  const sourceStatus = song.sourceStatus === undefined ? undefined : song.sourceStatus;
  if (!Number.isSafeInteger(song.version) || typeof song.version !== 'number' || song.version < 1 ||
      (song.reviewStatus !== 'reviewed' && song.reviewStatus !== 'unverified') ||
      (publicationStatus !== 'published' && publicationStatus !== 'unpublished' && publicationStatus !== 'unknown') ||
      (sourceStatus !== undefined && sourceStatus !== 'published' && sourceStatus !== 'needs_review' && sourceStatus !== 'conflict') ||
      !Array.isArray(song.sections) || song.sections.length > 1000 ||
      !Array.isArray(song.warnings) || song.warnings.length > 1000) {
    throw new Error('Song version, review status, sections or warnings are invalid.');
  }
  return {
    id: string(song.id, 'Song ID', 200),
    version: song.version,
    revision: nullableString(song.revision, 'Revision', 200),
    title: string(song.title, 'Title', 4096),
    titleTamil: nullableString(song.titleTamil, 'Tamil title', 4096),
    author: nullableString(song.author, 'Author', 4096),
    copyright: nullableString(song.copyright, 'Copyright', 4096),
    ...(Object.prototype.hasOwnProperty.call(song, 'publicationStatus') ? { publicationStatus } : {}),
    ...(sourceStatus !== undefined ? { sourceStatus } : {}),
    reviewStatus: song.reviewStatus,
    warnings: song.warnings.map((value: unknown) => {
      const warning = object(value, ['code'], 'Warning');
      return { code: string(warning.code, 'Warning code', 200) };
    }),
    sections: song.sections.map(parseSection),
  };
}

/** Validate an already decoded JSON value; callers must enforce a file-size limit first. */
export function parseWebsiteSnapshot(value: unknown): WebsiteSnapshot {
  if (isRecord(value) && value.format === 'bethel-presenter-songs' &&
      typeof value.version === 'number' && Number.isSafeInteger(value.version) && value.version > 1) {
    throw new Error(`Website song snapshot version ${value.version} is not supported by this Presenter. Use a compatible Presenter version.`);
  }
  const root = object(value, ['format', 'version', 'intent', 'libraryId', 'snapshotId', 'exportedAt', 'songCount', 'songs'], 'Snapshot');
  if (root.format !== 'bethel-presenter-songs' || root.version !== 1 || root.intent !== 'website-full-snapshot' ||
      !Array.isArray(root.songs) || root.songs.length > 100_000 ||
      typeof root.songCount !== 'number' || !Number.isSafeInteger(root.songCount) || root.songCount !== root.songs.length) {
    throw new Error('Unsupported or invalid website snapshot.');
  }
  const exportedAt = string(root.exportedAt, 'Export date', 24);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(exportedAt) ||
      !Number.isFinite(Date.parse(exportedAt)) || new Date(exportedAt).toISOString() !== exportedAt) {
    throw new Error('Export date must be a valid UTC timestamp with milliseconds.');
  }
  const songs = root.songs.map(parseWebsiteSong);
  if (new Set(songs.map((song) => song.id)).size !== songs.length) throw new Error('Snapshot contains duplicate song IDs.');
  return {
    format: 'bethel-presenter-songs', version: 1, intent: 'website-full-snapshot',
    libraryId: string(root.libraryId, 'Library ID', 200), snapshotId: string(root.snapshotId, 'Snapshot ID', 200),
    exportedAt, songCount: songs.length, songs,
  };
}

/**
 * Split only for display. Indices are UTF-16 offsets into the unchanged
 * section text, so separators and original line endings remain in the base.
 */
export function websiteSlides(sections: readonly WebsiteSection[]): WebsiteSlide[] {
  const slides: WebsiteSlide[] = [];
  sections.forEach((section, sectionIndex) => {
    const separators = /(?:\r\n|\r(?!\n)|\n)[ \t]*(?:\r\n|\r(?!\n)|\n)(?:[ \t]*(?:\r\n|\r(?!\n)|\n))*/g;
    let start = 0;
    const add = (end: number) => {
      const text = section.text.slice(start, end);
      if (text.trim()) slides.push({ sectionIndex, kind: section.kind, label: section.label, start, end, text });
    };
    for (const match of section.text.matchAll(separators)) {
      add(match.index);
      start = match.index + match[0].length;
    }
    add(section.text.length);
  });
  return slides;
}

function sameSong(left: WebsiteSong, right: WebsiteSong): boolean {
  const fields = (song: WebsiteSong) => [
    song.id, song.version, song.revision, song.title, song.titleTamil, song.author, song.copyright,
    song.publicationStatus ?? 'unknown', song.sourceStatus ?? 'unknown', song.reviewStatus,
    song.warnings.map((warning) => warning.code),
    song.sections.map((section) => [section.kind, section.label, section.text]),
  ];
  return JSON.stringify(fields(left)) === JSON.stringify(fields(right));
}

/** Pure merge plan: missing records are never deleted and all inputs are left untouched. */
export function mergeWebsiteSnapshot(entries: readonly WebsiteEntry[], snapshot: WebsiteSnapshot): MergeResult {
  const result: MergeResult = { entries: structuredClone([...entries]), added: 0, updated: 0, conflicts: 0, skipped: [] };
  const keys = new Map<string, WebsiteEntry>();
  for (const entry of result.entries) {
    const key = JSON.stringify([entry.libraryId, entry.base.id]);
    if (keys.has(key)) throw new Error('Existing library contains duplicate website identities.');
    keys.set(key, entry);
  }
  for (const song of snapshot.songs) {
    const key = JSON.stringify([snapshot.libraryId, song.id]);
    const existing = keys.get(key);
    if (!existing) {
      const entry: WebsiteEntry = { libraryId: snapshot.libraryId, base: structuredClone(song), localOverride: null, incoming: null, hidden: false };
      result.entries.push(entry);
      keys.set(key, entry);
      result.added++;
      continue;
    }
    const latest = existing.incoming ?? existing.base;
    if (song.version < latest.version) {
      result.skipped.push({ id: song.id, reason: 'older' });
    } else if (song.version === latest.version) {
      if (!sameSong(song, latest)) result.skipped.push({ id: song.id, reason: 'inconsistent' });
    } else if (existing.localOverride || existing.incoming) {
      existing.incoming = structuredClone(song);
      result.conflicts++;
    } else {
      existing.base = structuredClone(song);
      result.updated++;
    }
  }
  return result;
}
