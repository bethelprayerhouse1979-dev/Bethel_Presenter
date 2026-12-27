/**
 * Experimental, offline-only v2 model. It is not connected to Presenter
 * storage, import, IPC or sync. Mock evidence must never authorize a commit.
 */
import { parseWebsiteSong, websiteSlides } from './songTransfer';
import type { WebsiteSong } from './songTransfer';
import { parseSongLibrary } from './songs';
import type { SongLibrary, SongRecord } from './songs';

export type WebsiteSongV2 = WebsiteSong & {
  status: 'published' | 'needs_review' | 'conflict';
  lastRestoreEpoch: number;
  restoreProvenance: null;
};

export interface WebsiteSnapshotV2 {
  format: 'bethel-presenter-songs';
  version: 2;
  intent: 'website-full-snapshot';
  libraryId: string;
  snapshotId: string;
  exportedAt: string;
  songCount: number;
  songs: WebsiteSongV2[];
}

type VersionedSong = { formatVersion: 1; song: WebsiteSong } | { formatVersion: 2; song: WebsiteSongV2 };
type ReviewReason = 'existing-conflict' | 'unknown-base-epoch' | 'manual-coordination' | 'local-edit';
type ExperimentalWebsite = {
  libraryId: string;
  base: VersionedSong;
  incoming: VersionedSong | null;
  reviewReason: ReviewReason | null;
  decision: 'pending' | 'keep-current' | null;
};
export type ExperimentalSong = Omit<SongRecord, 'website'> & { website: ExperimentalWebsite | null };
export interface ExperimentalLibrary {
  version: 2;
  generation: number;
  songs: ExperimentalSong[];
  schedule: string[];
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const canonicalUuid = (value: string): boolean => value.length === 36 && uuid.test(value);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function fields(value: unknown, names: readonly string[], label: string): Record<string, unknown> {
  if (!isRecord(value) || Object.keys(value).length !== names.length ||
      names.some((name) => !Object.prototype.hasOwnProperty.call(value, name))) {
    throw new Error(`${label}: missing or unsupported fields.`);
  }
  return value;
}

// JSON.parse alone silently accepts duplicate keys, including escaped spellings.
function strictJson(raw: string): unknown {
  if (new TextEncoder().encode(raw).length > 64 * 1024 * 1024) throw new Error('Snapshot exceeds the 64 MiB limit.');
  const parsed: unknown = JSON.parse(raw);
  let at = 0;
  const whitespace = () => { while (/[ \t\r\n]/.test(raw[at] || '\0')) at++; };
  function readString(): string {
    const start = at++;
    while (at < raw.length) {
      if (raw[at] === '\\') { at += 2; continue; }
      if (raw[at++] === '"') return JSON.parse(raw.slice(start, at)) as string;
    }
    throw new Error('Invalid JSON string.');
  }
  function readValue(depth: number): void {
    if (depth > 64) throw new Error('JSON nesting exceeds the experimental limit.');
    whitespace();
    if (raw[at] === '"') { readString(); return; }
    if (raw[at] === '{') {
      at++; whitespace();
      const seen = new Set<string>();
      if (raw[at] === '}') { at++; return; }
      for (;;) {
        whitespace();
        const key = readString();
        if (seen.has(key)) throw new Error('Duplicate JSON key.');
        seen.add(key);
        whitespace(); at++; readValue(depth + 1); whitespace();
        if (raw[at++] === '}') return;
      }
    }
    if (raw[at] === '[') {
      at++; whitespace();
      if (raw[at] === ']') { at++; return; }
      for (;;) {
        readValue(depth + 1); whitespace();
        if (raw[at++] === ']') return;
      }
    }
    while (at < raw.length && !/[,}\] \t\r\n]/.test(raw[at])) at++;
  }
  readValue(0);
  return parsed;
}

const v1SongKeys = ['id', 'version', 'revision', 'title', 'titleTamil', 'author', 'copyright',
  'reviewStatus', 'warnings', 'sections'] as const;
const v2SongKeys = [...v1SongKeys, 'status', 'lastRestoreEpoch', 'restoreProvenance'] as const;
const sectionKinds = new Set(['verse', 'chorus', 'pre-chorus', 'bridge', 'other', 'unclassified']);
const validUnicodeText = (value: string): boolean =>
  !value.includes('\0') && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value);

function v2String(value: unknown, label: string, maximum: number, allowEmpty = false): string {
  if (typeof value !== 'string' || value.length > maximum || (!allowEmpty && !value.trim()) || !validUnicodeText(value)) {
    throw new Error(`Invalid v2 ${label}.`);
  }
  return value;
}

function v2NullableString(value: unknown, label: string, maximum: number): string | null {
  return value === null ? null : v2String(value, label, maximum, true);
}

function v1Fields(value: Record<string, unknown> | WebsiteSong): Record<string, unknown> {
  return Object.fromEntries(v1SongKeys.map((key) => [key, value[key]]));
}

export function parseExperimentalWebsiteSongV2(value: unknown): WebsiteSongV2 {
  const item = fields(value, v2SongKeys, 'Website v2 song');
  if (typeof item.id !== 'string' || !canonicalUuid(item.id) ||
      (item.status !== 'published' && item.status !== 'needs_review' && item.status !== 'conflict') ||
      typeof item.lastRestoreEpoch !== 'number' || !Number.isSafeInteger(item.lastRestoreEpoch) ||
      item.lastRestoreEpoch < 0 || item.restoreProvenance !== null) {
    throw new Error('Unsupported v2 song identity, status or restore provenance.');
  }
  if (!Number.isSafeInteger(item.version) || typeof item.version !== 'number' || item.version < 1 ||
      (item.reviewStatus !== 'reviewed' && item.reviewStatus !== 'unverified') ||
      !Array.isArray(item.sections) || item.sections.length < 1 || item.sections.length > 100 ||
      !Array.isArray(item.warnings) || item.warnings.length > 1000) {
    throw new Error('Invalid v2 song version, review status, sections or warnings.');
  }
  const sections = item.sections.map((raw: unknown) => {
    const section = fields(raw, ['kind', 'label', 'text'], 'Website v2 section');
    if (typeof section.kind !== 'string' || !sectionKinds.has(section.kind)) {
      throw new Error('Unsupported v2 website section kind.');
    }
    return {
      kind: section.kind as WebsiteSong['sections'][number]['kind'],
      label: v2NullableString(section.label, 'section label', 512),
      text: v2String(section.text, 'section text', 20_000),
    };
  });
  const warnings = item.warnings.map((raw: unknown) => {
    const warning = fields(raw, ['code'], 'Website v2 warning');
    return { code: v2String(warning.code, 'warning code', 200) };
  });
  if (warnings.length > 1 || warnings.some((warning) => warning.code !== 'needs_attention')) {
    throw new Error('Unsupported v2 website warning.');
  }
  const base: WebsiteSong = {
    id: item.id,
    version: item.version,
    revision: v2NullableString(item.revision, 'revision', 200),
    title: v2String(item.title, 'title', 4096),
    titleTamil: v2NullableString(item.titleTamil, 'Tamil title', 4096),
    author: v2NullableString(item.author, 'author', 4096),
    copyright: v2NullableString(item.copyright, 'copyright', 4096),
    reviewStatus: item.reviewStatus,
    warnings,
    sections,
  };
  const slideCount = websiteSlides(base.sections).length;
  if (slideCount === 0) throw new Error('Website song must contain at least one slide.');
  if (slideCount > 1000) throw new Error(`Website song produces ${slideCount} slides; Presenter supports at most 1,000.`);
  return { ...base, status: item.status, lastRestoreEpoch: item.lastRestoreEpoch, restoreProvenance: null };
}

export function parseExperimentalSnapshotV2(raw: string): WebsiteSnapshotV2 {
  const root = fields(strictJson(raw), ['format', 'version', 'intent', 'libraryId', 'snapshotId', 'exportedAt',
    'songCount', 'songs'], 'Website v2 snapshot');
  if (root.format !== 'bethel-presenter-songs' || root.version !== 2 || root.intent !== 'website-full-snapshot' ||
      typeof root.libraryId !== 'string' || !root.libraryId.trim() || root.libraryId.length > 200 ||
      typeof root.snapshotId !== 'string' || !root.snapshotId.trim() || root.snapshotId.length > 200 ||
      typeof root.exportedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(root.exportedAt) ||
      !Number.isFinite(Date.parse(root.exportedAt)) || new Date(root.exportedAt).toISOString() !== root.exportedAt ||
      !Array.isArray(root.songs) || root.songs.length > 100_000 || root.songCount !== root.songs.length) {
    throw new Error('Invalid or unsupported v2 snapshot.');
  }
  const songs = root.songs.map(parseExperimentalWebsiteSongV2);
  for (let index = 1; index < songs.length; index++) {
    if (songs[index - 1].id >= songs[index].id) throw new Error('Website song IDs must be unique and sorted.');
  }
  return { format: 'bethel-presenter-songs', version: 2, intent: 'website-full-snapshot',
    libraryId: root.libraryId, snapshotId: root.snapshotId, exportedAt: root.exportedAt,
    songCount: songs.length, songs };
}

/** Call only after the actual v1 journal has been recovered; this function performs no disk I/O. */
export function migrateExperimentalV1(value: unknown, journalRecovered: boolean): ExperimentalLibrary {
  if (journalRecovered !== true) throw new Error('Recover the v1 journal before migration.');
  const original = parseSongLibrary(value);
  return {
    version: 2, generation: original.generation, schedule: [...original.schedule],
    songs: original.songs.map((item) => ({
      ...structuredClone(item),
      website: item.website ? {
        libraryId: item.website.libraryId,
        base: { formatVersion: 1, song: structuredClone(item.website.base) },
        incoming: item.website.incoming ? { formatVersion: 1, song: structuredClone(item.website.incoming) } : null,
        reviewReason: item.website.incoming ? 'existing-conflict' : null,
        decision: item.website.incoming ? 'pending' : null,
      } : null,
    })),
  };
}

function parseVersioned(value: unknown): VersionedSong {
  const wrapper = fields(value, ['formatVersion', 'song'], 'Stored website song');
  if (wrapper.formatVersion === 1) return { formatVersion: 1, song: parseWebsiteSong(wrapper.song) };
  if (wrapper.formatVersion === 2) return { formatVersion: 2, song: parseExperimentalWebsiteSongV2(wrapper.song) };
  throw new Error('Unsupported stored website song version.');
}

function v1ValidationSong(value: VersionedSong): WebsiteSong {
  if (value.formatVersion === 1) return value.song;
  const song = value.song;
  const firstNonWhitespace = song.title.search(/\S/u);
  const title = song.title.length <= 1000 ? song.title : song.title.slice(firstNonWhitespace, firstNonWhitespace + 1000);
  // This compatibility view is only used to reuse v1 validation for unrelated
  // local fields. The parsed v2 song remains unchanged in the returned model.
  return {
    id: song.id,
    version: song.version,
    revision: song.revision,
    title,
    titleTamil: song.titleTamil?.slice(0, 1000) ?? null,
    author: song.author?.slice(0, 1000) ?? null,
    copyright: song.copyright?.slice(0, 2000) ?? null,
    reviewStatus: song.reviewStatus,
    warnings: song.warnings,
    sections: song.sections.map((section) => ({ ...section, label: section.label?.slice(0, 500) ?? null })),
  };
}

export function parseExperimentalLibrary(value: unknown): ExperimentalLibrary {
  const root = fields(value, ['version', 'generation', 'songs', 'schedule'], 'Experimental library');
  if (root.version !== 2 || !Array.isArray(root.songs)) throw new Error('Unsupported experimental library.');
  const websites: (ExperimentalWebsite | null)[] = root.songs.map((raw: unknown) => {
    if (!isRecord(raw)) throw new Error('Invalid experimental song.');
    if (raw.website === null) return null;
    const web = fields(raw.website, ['libraryId', 'base', 'incoming', 'reviewReason', 'decision'], 'Experimental website song');
    if (typeof web.libraryId !== 'string' || !web.libraryId.trim() || web.libraryId.length > 200) throw new Error('Invalid website library ID.');
    const base = parseVersioned(web.base);
    const incoming = web.incoming === null ? null : parseVersioned(web.incoming);
    if ((!incoming && (web.reviewReason !== null || web.decision !== null)) ||
        (incoming && (incoming.song.id !== base.song.id ||
          (web.reviewReason !== 'existing-conflict' && web.reviewReason !== 'unknown-base-epoch' &&
            web.reviewReason !== 'manual-coordination' && web.reviewReason !== 'local-edit') ||
          (web.decision !== 'pending' && web.decision !== 'keep-current'))) ||
        (incoming && web.reviewReason === 'existing-conflict' &&
          (base.formatVersion !== 1 || incoming.formatVersion !== 1 || incoming.song.version <= base.song.version)) ||
        (incoming && web.reviewReason === 'unknown-base-epoch' &&
          (base.formatVersion !== 1 || incoming.formatVersion !== 2)) ||
        (incoming && web.reviewReason === 'manual-coordination' &&
          (base.formatVersion !== 2 || incoming.formatVersion !== 2)) ||
        (incoming && web.reviewReason === 'local-edit' &&
          (base.formatVersion !== 2 || incoming.formatVersion !== 2 ||
            incoming.song.lastRestoreEpoch !== base.song.lastRestoreEpoch || incoming.song.version <= base.song.version))) {
      throw new Error('Inconsistent experimental review state.');
    }
    return { libraryId: web.libraryId, base, incoming,
      reviewReason: web.reviewReason as ReviewReason | null, decision: web.decision as ExperimentalWebsite['decision'] };
  });
  const v1View = {
    version: 1, generation: root.generation, schedule: root.schedule,
    songs: root.songs.map((raw: unknown, index: number) => {
      if (!isRecord(raw)) throw new Error('Invalid experimental song.');
      const web = websites[index];
      return { ...raw, website: web ? { libraryId: web.libraryId,
        base: v1ValidationSong(web.base), incoming: null } : null };
    }),
  };
  const checked: SongLibrary = parseSongLibrary(v1View);
  return { version: 2, generation: checked.generation, schedule: checked.schedule,
    songs: checked.songs.map((song, index) => ({ ...song, website: websites[index] })) };
}

function boundedJson(value: unknown, label: string): string {
  const raw = JSON.stringify(value);
  if (new TextEncoder().encode(raw).length > 64 * 1024 * 1024) throw new Error(`${label} exceeds the 64 MiB limit.`);
  return raw;
}

export function encodeExperimentalLibrary(value: unknown): string {
  return boundedJson(parseExperimentalLibrary(value), 'Library');
}

export function parseExperimentalLibraryJson(raw: string): ExperimentalLibrary {
  return parseExperimentalLibrary(strictJson(raw));
}

export function encodeExperimentalBackup(value: unknown, createdAt: string): string {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(createdAt) ||
      !Number.isFinite(Date.parse(createdAt)) || new Date(createdAt).toISOString() !== createdAt) {
    throw new Error('Invalid backup timestamp.');
  }
  return boundedJson({ format: 'bethel-presenter-song-backup', version: 2, intent: 'presenter-song-backup',
    createdAt, library: parseExperimentalLibrary(value) }, 'Backup');
}

export function parseExperimentalBackup(raw: string): { sourceVersion: 1 | 2; library: ExperimentalLibrary } {
  const item = fields(strictJson(raw), ['format', 'version', 'intent', 'createdAt', 'library'], 'Experimental backup');
  if (item.format !== 'bethel-presenter-song-backup' || (item.version !== 1 && item.version !== 2) ||
      item.intent !== 'presenter-song-backup' || typeof item.createdAt !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(item.createdAt) ||
      !Number.isFinite(Date.parse(item.createdAt)) || new Date(item.createdAt).toISOString() !== item.createdAt) {
    throw new Error('Unsupported or invalid experimental backup.');
  }
  return { sourceVersion: item.version,
    library: item.version === 1 ? migrateExperimentalV1(item.library, true) : parseExperimentalLibrary(item.library) };
}

/**
 * Produces a preview only. Restore epochs are unverified hints, not authority
 * or proof that an offline Presenter detected every website restore.
 */
export function previewExperimentalMerge(
  value: unknown, rawSnapshot: string, makeId: () => string,
): { library: ExperimentalLibrary; applyAllowed: false; added: number; pending: number } {
  const library = parseExperimentalLibrary(value);
  const snapshot = parseExperimentalSnapshotV2(rawSnapshot);
  const byId = new Map<string, ExperimentalSong>();
  const canonicalized = new Map<string, string>();
  for (const song of library.songs) {
    if (!song.website || song.website.libraryId !== snapshot.libraryId) continue;
    const id = song.website.base.song.id;
    byId.set(id, song);
    const canonical = id.trim().replace(/^\{(.+)\}$/, '$1').toLowerCase();
    if (canonicalUuid(canonical)) {
      const prior = canonicalized.get(canonical);
      if (prior !== undefined && prior !== id) throw new Error('Ambiguous existing website IDs.');
      canonicalized.set(canonical, id);
    }
  }
  let added = 0;
  for (const incoming of snapshot.songs) {
    const alternate = canonicalized.get(incoming.id);
    if (alternate !== undefined && alternate !== incoming.id) throw new Error('Ambiguous legacy website ID; manual review is required.');
    const target = byId.get(incoming.id);
    if (!target) {
      const id = makeId();
      const song: ExperimentalSong = { id, origin: 'website', local: null, hidden: false,
        acknowledged: false, reviewed: false, issues: [], website: {
          libraryId: snapshot.libraryId, base: { formatVersion: 2, song: incoming },
          incoming: null, reviewReason: null, decision: null,
        } };
      library.songs.push(song); byId.set(incoming.id, song); added++;
      continue;
    }
    const web = target.website;
    if (!web) throw new Error('Inconsistent website identity.');
    if (web.incoming?.formatVersion === 1) throw new Error('Resolve the existing v1 conflict before previewing v2.');
    const latest = web.incoming ?? web.base;
    if (latest.formatVersion === 2) {
      const manualCoordinationHint = incoming.lastRestoreEpoch !== latest.song.lastRestoreEpoch ||
        incoming.version < latest.song.version;
      if (incoming.lastRestoreEpoch === latest.song.lastRestoreEpoch && incoming.version === latest.song.version) {
        if (JSON.stringify(incoming) !== JSON.stringify(latest.song)) throw new Error('Website version has inconsistent content.');
        continue;
      }
      if (manualCoordinationHint) {
        web.incoming = { formatVersion: 2, song: incoming };
        web.reviewReason = 'manual-coordination';
        web.decision = 'pending';
        target.acknowledged = false;
        target.reviewed = false;
        target.issues = target.issues.map((issue) => ({ ...issue, stale: true, checked: false }));
        continue;
      }
    }
    const reason: ReviewReason | null = web.base.formatVersion === 1 ? 'unknown-base-epoch' :
      web.reviewReason ?? (target.local ? 'local-edit' : null);
    if (reason) {
      web.incoming = { formatVersion: 2, song: incoming };
      web.reviewReason = reason;
      web.decision = 'pending';
    } else {
      web.base = { formatVersion: 2, song: incoming };
    }
    target.acknowledged = false;
    target.reviewed = false;
    target.issues = target.issues.map((issue) => ({ ...issue, stale: true, checked: false }));
  }
  const checked = parseExperimentalLibrary(library);
  return { library: checked, applyAllowed: false, added,
    pending: checked.songs.filter((song) => song.website?.decision === 'pending').length };
}

function pendingExperimentalReview(value: unknown, songId: string, expected: unknown): {
  library: ExperimentalLibrary; website: ExperimentalWebsite;
} {
  const library = parseExperimentalLibrary(value);
  const song = library.songs.find((item) => item.id === songId);
  if (!song?.website?.incoming || song.website.decision !== 'pending') throw new Error('No pending website review.');
  if (!isRecord(expected) || expected.id !== songId) throw new Error('A previously reviewed song is required.');
  const reviewed = parseExperimentalLibrary({ version: 2, generation: 0, songs: [expected], schedule: [] }).songs[0];
  if (JSON.stringify(song) !== JSON.stringify(reviewed)) throw new Error('The song changed; review it again.');
  return { library, website: song.website };
}

/** Simulates an explicit decision without changing local edits or deleting either candidate. */
export function keepExperimentalCurrent(value: unknown, songId: string, expected: unknown): ExperimentalLibrary {
  const { library, website } = pendingExperimentalReview(value, songId, expected);
  website.decision = 'keep-current';
  return parseExperimentalLibrary(library);
}

export function useExperimentalIncoming(value: unknown, songId: string, expected: unknown): ExperimentalLibrary {
  const { library, website } = pendingExperimentalReview(value, songId, expected);
  if (!website.incoming) throw new Error('No pending website review.');
  website.base = website.incoming;
  website.incoming = null;
  website.reviewReason = null;
  website.decision = null;
  return parseExperimentalLibrary(library);
}
