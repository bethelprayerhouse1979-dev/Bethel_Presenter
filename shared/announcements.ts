export type LocalizedText = { en: string | null; ta: string | null };
export type AnnouncementRef = { assetId: string; binaryVersion: string };
export type AnnouncementAsset = { id: string; binaryVersion: string; contentType: 'image/png' | 'image/jpeg'; sizeBytes: number; sha256: string; width: number; height: number };
type Span = { text: string; b?: boolean; i?: boolean };
export type AnnouncementBlock =
  | { t: 'p' | 'quote'; spans: Span[] }
  | { t: 'h'; level: 2 | 3; text: string }
  | { t: 'ul' | 'ol'; items: { spans: Span[] }[] }
  | { t: 'img'; imageId: string; alt?: string }
  | { t: 'a'; href: string; text: string }
  | { t: 'table'; columns: 2 | 3; rows: { cells: string[] }[] };
export type AnnouncementDoc = { v: 1; blocks: AnnouncementBlock[] };
export type AnnouncementOccurrence = {
  id: string; meetingId: string | null; seriesId: string | null; date: string; time: string | null;
  durationMinutes: number | null; title: LocalizedText; details: LocalizedText; venue: LocalizedText;
  cancelled: boolean; changed: boolean; onlineUrl: string | null; venueMapUrl: string | null;
};
export type AnnouncementSeries = { id: string; title: LocalizedText; pattern: LocalizedText | null; from: string; to: string; nextOccurrenceId: string | null };
type CommonPost = { id: string; revision: string; title: LocalizedText; body: { en: AnnouncementDoc | null; ta: AnnouncementDoc | null }; visibility: { showFrom: string; showThrough: string | null; expiresAt: string | null } };
export type AnnouncementPost = CommonPost & (
  | { kind: 'meetings'; category: 'SPECIFIC_DAYS'; occurrences: AnnouncementOccurrence[]; series: AnnouncementSeries[]; poster: AnnouncementRef | null }
  | { kind: 'weekly'; category: 'WEEKLY_SCHEDULE'; week: { from: string; to: string }; occurrences: AnnouncementOccurrence[] }
  | { kind: 'gallery'; category: 'IMAGE'; images: (AnnouncementRef & { caption: LocalizedText; alt: LocalizedText })[] }
  | { kind: 'text'; category: 'ANNOUNCEMENT' }
);
export type AnnouncementSnapshot = { format: 'bethel-presenter-announcements'; version: 2; sourceId: string; snapshotId: string; generatedAt: string; branchId: string; branchName: string; timezone: 'Asia/Kolkata'; asOfDate: string; complete: true; itemCount: number; announcements: AnnouncementPost[]; assets: AnnouncementAsset[] };
export type AnnouncementDesign = { language: 'en' | 'ta'; theme: 'cream' | 'wine' | 'midnight'; ratio: 'wide' | 'standard'; style: 'comfortable' | 'large'; flow: 'guided' | 'direct'; poster: boolean; captions: boolean };
export const defaultAnnouncementDesign: AnnouncementDesign = { language: 'ta', theme: 'wine', ratio: 'wide', style: 'comfortable', flow: 'guided', poster: true, captions: true };
export type AnnouncementUnit = { text?: string; date?: string; day?: string; weekday?: string; time?: string; title?: string; cancelled?: boolean; changed?: boolean; continued?: boolean; continues?: boolean; meetings?: AnnouncementUnit[]; totalMeetings?: number };
export type AnnouncementSlide = { kind: 'opening' | 'text' | 'rows' | 'board' | 'day' | 'image'; title: string; subtitle: string; eyebrow: string; role: 'opening' | 'overview' | 'daily' | 'details' | 'changes' | 'poster' | 'images'; units: AnnouncementUnit[]; imageDigest?: string; caption?: string };
export type AnnouncementLive = { sourceId: string; branchId: string; branchName: string; postId: string; revision: string; title: string; slides: AnnouncementSlide[]; index: number; design: AnnouncementDesign };
export const announcementCacheLimit = 500 * 1024 * 1024;
export type AnnouncementOfflinePost = { key: string; title: string; listed: boolean; storedBytes: number };
export type AnnouncementCacheMode = 'persistent' | 'session';
export type AnnouncementLibrary = { snapshot: AnnouncementSnapshot | null; checkedAt: string | null; availableDigests: string[]; designs: Record<string, AnnouncementDesign>; connectionMatches: boolean; cacheBytes: number; offline: AnnouncementOfflinePost[]; cacheMode: AnnouncementCacheMode };
export type AnnouncementStage = { token: string; snapshot: AnnouncementSnapshot; added: number; updated: number; removed: number; connectionChanged: boolean };
export type AnnouncementApplyResult = { library: AnnouncementLibrary };
export type AnnouncementDownloadPlan = { token: string | null; postCount: number; imageCount: number; presentCount: number; downloadCount: number; downloadBytes: number; removeCount: number; removeBytes: number; cacheBytes: number; protectedBytes: number; limitBytes: number; fits: boolean; reason: string | null };
export type AnnouncementDownloadResult = { library: AnnouncementLibrary; downloaded: number; failures: { assetId: string; title: string; message: string }[] };

export function announcementPostAssets(snapshot: AnnouncementSnapshot, post: AnnouncementPost): AnnouncementAsset[] {
  const ids = new Set([...(post.kind === 'meetings' && post.poster ? [post.poster.assetId] : []),
    ...(post.kind === 'gallery' ? post.images.map((image) => image.assetId) : []),
    ...[post.body.en, post.body.ta].flatMap((doc) => doc?.blocks.flatMap((block) => block.t === 'img' ? [block.imageId] : []) ?? [])]);
  return snapshot.assets.filter((asset) => ids.has(asset.id));
}
export const announcementKey = (snapshot: Pick<AnnouncementSnapshot, 'sourceId' | 'branchId'>, postId: string): string => JSON.stringify([snapshot.sourceId, snapshot.branchId, postId]);

export type AnnouncementRange = { from: string; to: string };

export type AnnouncementOverlap = {
  leftId: string;
  rightId: string;
  leftTitle: string;
  rightTitle: string;
  from: string;
  to: string;
  sharedDates: string[];
};

export function validAnnouncementRange(range: AnnouncementRange): boolean {
  const validDate = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000') &&
    Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) &&
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
  return validDate(range.from) && validDate(range.to) && range.from <= range.to;
}

export function announcementRangePreset(from: string, preset: 'week' | 'ten'): AnnouncementRange {
  if (!validAnnouncementRange({ from, to: from })) throw new Error('Choose a valid start date first.');
  const start = new Date(`${from}T00:00:00.000Z`);
  if (preset === 'week') start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + (preset === 'week' ? 7 : 9));
  const result = { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
  if (!validAnnouncementRange(result)) throw new Error('The date range is outside the supported calendar.');
  return result;
}

export function announcementMatchesRange(post: AnnouncementPost, range: AnnouncementRange): boolean {
  if (!validAnnouncementRange(range)) throw new Error('The announcement date range is invalid.');
  if (post.kind === 'text' || post.kind === 'gallery' || !post.occurrences.length) return true;
  return post.occurrences.some((occurrence) =>
    occurrence.date >= range.from && occurrence.date <= range.to);
}

export function weeklyAnnouncementOverlaps(
  snapshot: AnnouncementSnapshot,
  range?: AnnouncementRange,
): AnnouncementOverlap[] {
  if (range && !validAnnouncementRange(range)) throw new Error('The announcement date range is invalid.');
  const weekly = snapshot.announcements.filter((post): post is AnnouncementPost & { kind: 'weekly'; occurrences: AnnouncementOccurrence[] } =>
    post.kind === 'weekly');
  const dates = weekly.map((post) => new Set(post.occurrences.map((occurrence) => occurrence.date)));
  const overlaps: AnnouncementOverlap[] = [];
  for (let leftIndex = 0; leftIndex < weekly.length; leftIndex++) {
    for (let rightIndex = leftIndex + 1; rightIndex < weekly.length; rightIndex++) {
      const left = weekly[leftIndex];
      const right = weekly[rightIndex];
      let from = left.week.from > right.week.from ? left.week.from : right.week.from;
      let to = left.week.to < right.week.to ? left.week.to : right.week.to;
      if (range) {
        if (range.from > from) from = range.from;
        if (range.to < to) to = range.to;
      }
      if (from > to) continue;
      const leftDates = dates[leftIndex];
      const rightDates = dates[rightIndex];
      const sharedDates = [...leftDates].filter((date) =>
        rightDates.has(date) && date >= from && date <= to).sort();
      overlaps.push({
        leftId: left.id,
        rightId: right.id,
        leftTitle: left.title.ta || left.title.en || 'Unnamed weekly post',
        rightTitle: right.title.ta || right.title.en || 'Unnamed weekly post',
        from,
        to,
        sharedDates,
      });
    }
  }
  return overlaps;
}

const fail = (): never => { throw new Error('Invalid or unsupported announcement data.'); };
const obj = (x: unknown, required: string[], optional: string[] = []): Record<string, unknown> => {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return fail();
  const o = x as Record<string, unknown>;
  if (required.some(k => !Object.prototype.hasOwnProperty.call(o, k)) || Object.keys(o).some(k => !required.includes(k) && !optional.includes(k))) return fail();
  return o;
};
const text = (x: unknown, max = 40000, min = 0): string => {
  if (typeof x !== 'string' || x.length < min || x.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(x)) return fail();
  return x;
};
const id = (x: unknown): string => { const s = text(x, 200, 1); if (!s.trim() || s === '.' || s === '..' || /[\u0000-\u001f\u007f]/.test(s)) return fail(); return s; };
const nullableId = (x: unknown): string | null => x === null ? null : id(x);
const positive = (x: unknown): string => { const s = text(x, 200, 1); if (!/^[1-9]\d*$/.test(s)) return fail(); return s; };
const integer = (x: unknown, min: number, max: number): number => { if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < min || x > max) return fail(); return x; };
const bool = (x: unknown): boolean => { if (typeof x !== 'boolean') return fail(); return x; };
const array = (x: unknown, max: number, min = 0): unknown[] => { if (!Array.isArray(x) || x.length < min || x.length > max) return fail(); return x; };
const date = (x: unknown): string => { const s = text(x, 10, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || s.startsWith('0000') || !Number.isFinite(Date.parse(s + 'T00:00:00.000Z')) || new Date(s + 'T00:00:00.000Z').toISOString().slice(0, 10) !== s) return fail(); return s; };
const timestamp = (x: unknown): string => { const s = text(x, 24, 24); if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString() !== s) return fail(); return s; };
const local = (x: unknown, required = false): LocalizedText => { const o = obj(x, ['en', 'ta']); const en = o.en === null ? null : text(o.en); const ta = o.ta === null ? null : text(o.ta); if (required && !en?.trim() && !ta?.trim()) return fail(); return { en, ta }; };
const url = (x: unknown): string | null => { if (x === null) return null; const s = text(x, 4000, 1); try { const u = new URL(s); if (u.protocol !== 'https:' || u.username || u.password) return fail(); } catch { return fail(); } return s; };
const ref = (x: unknown): AnnouncementRef => { const o = obj(x, ['assetId', 'binaryVersion']); return { assetId: id(o.assetId), binaryVersion: positive(o.binaryVersion) }; };
const spans = (x: unknown): Span[] => array(x, 10000, 1).map(v => { const o = obj(v, ['text'], ['b', 'i']); return { text: text(o.text, 2000, 1), ...(o.b === undefined ? {} : { b: bool(o.b) }), ...(o.i === undefined ? {} : { i: bool(o.i) }) }; });
function doc(x: unknown, images: string[]): AnnouncementDoc | null {
  if (x === null) return null;
  const o = obj(x, ['v', 'blocks']); if (o.v !== 1) return fail();
  const blocks: AnnouncementBlock[] = array(o.blocks, 200, 1).map(v => {
    const b = obj(v, ['t'], ['spans', 'level', 'text', 'items', 'imageId', 'alt', 'href', 'columns', 'rows']);
    switch (b.t) {
      case 'p': case 'quote': obj(b, ['t', 'spans']); return { t: b.t, spans: spans(b.spans) };
      case 'h': obj(b, ['t', 'level', 'text']); if (b.level !== 2 && b.level !== 3) return fail(); return { t: 'h', level: b.level, text: text(b.text, 200, 1) };
      case 'ul': case 'ol': obj(b, ['t', 'items']); return { t: b.t, items: array(b.items, 10000, 1).map(item => { const i = obj(item, ['spans']); return { spans: spans(i.spans) }; }) };
      case 'img': { obj(b, ['t', 'imageId'], ['alt']); const imageId = id(b.imageId); images.push(imageId); return { t: 'img', imageId, ...(b.alt === undefined ? {} : { alt: text(b.alt, 200) }) }; }
      case 'a': { obj(b, ['t', 'href', 'text']); const href = text(b.href, 4000, 1); if (href.startsWith('/')) { if (href.startsWith('//') || href.includes('\\')) return fail(); } else url(href); return { t: 'a', href, text: text(b.text, 200, 1) }; }
      case 'table': { obj(b, ['t', 'columns', 'rows']); if (b.columns !== 2 && b.columns !== 3) return fail(); const columns = b.columns; return { t: 'table', columns, rows: array(b.rows, 20, 1).map(row => { const r = obj(row, ['cells']); const cells = array(r.cells, columns, columns).map(c => text(c, 200)); return { cells }; }) }; }
      default: return fail();
    }
  });
  return { v: 1, blocks };
}
function occurrence(x: unknown): AnnouncementOccurrence {
  const o = obj(x, ['id', 'meetingId', 'seriesId', 'date', 'time', 'durationMinutes', 'title', 'details', 'venue', 'cancelled', 'changed', 'onlineUrl', 'venueMapUrl']);
  const time = o.time === null ? null : text(o.time, 5, 5);
  if (time !== null && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return fail();
  return { id: id(o.id), meetingId: nullableId(o.meetingId), seriesId: nullableId(o.seriesId), date: date(o.date), time, durationMinutes: o.durationMinutes === null ? null : integer(o.durationMinutes, 1, 1440), title: local(o.title), details: local(o.details), venue: local(o.venue), cancelled: bool(o.cancelled), changed: bool(o.changed), onlineUrl: url(o.onlineUrl), venueMapUrl: url(o.venueMapUrl) };
}
const unique = (values: string[]): void => { if (new Set(values).size !== values.length) fail(); };
export function parseAnnouncementDesign(x: unknown): AnnouncementDesign {
  const o = obj(x, ['language', 'theme', 'ratio', 'style', 'flow', 'poster', 'captions']);
  if (!['en', 'ta'].includes(o.language as string) || !['cream', 'wine', 'midnight'].includes(o.theme as string) || !['wide', 'standard'].includes(o.ratio as string) || !['comfortable', 'large'].includes(o.style as string) || !['guided', 'direct'].includes(o.flow as string)) return fail();
  return { language: o.language as AnnouncementDesign['language'], theme: o.theme as AnnouncementDesign['theme'], ratio: o.ratio as AnnouncementDesign['ratio'], style: o.style as AnnouncementDesign['style'], flow: o.flow as AnnouncementDesign['flow'], poster: bool(o.poster), captions: bool(o.captions) };
}
export function parseAnnouncementSnapshot(raw: unknown): AnnouncementSnapshot {
  let encoded: string; try { encoded = JSON.stringify(raw); } catch { return fail(); }
  if (typeof encoded !== 'string' || new TextEncoder().encode(encoded).byteLength > 8 * 1024 * 1024) return fail();
  const o = obj(raw, ['format', 'version', 'sourceId', 'snapshotId', 'generatedAt', 'branchId', 'branchName', 'timezone', 'asOfDate', 'complete', 'itemCount', 'announcements', 'assets']);
  if (o.format !== 'bethel-presenter-announcements' || o.version !== 2 || o.timezone !== 'Asia/Kolkata' || o.complete !== true) return fail();
  const asOfDate = date(o.asOfDate), generatedAt = timestamp(o.generatedAt);
  if (new Date(Date.parse(generatedAt) + 5.5 * 3600000).toISOString().slice(0, 10) !== asOfDate) return fail();
  const assets: AnnouncementAsset[] = array(o.assets, 1000).map(v => { const a = obj(v, ['id', 'binaryVersion', 'contentType', 'sizeBytes', 'sha256', 'width', 'height']); const width = integer(a.width, 1, 40000000), height = integer(a.height, 1, 40000000); if (width * height > 40000000 || (a.contentType !== 'image/png' && a.contentType !== 'image/jpeg') || typeof a.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(a.sha256)) return fail(); return { id: id(a.id), binaryVersion: positive(a.binaryVersion), contentType: a.contentType, sizeBytes: integer(a.sizeBytes, 1, 20 * 1024 * 1024), sha256: a.sha256, width, height }; });
  unique(assets.map(a => a.id));
  for (const asset of assets) if (assets.some(other => other.sha256 === asset.sha256 && (other.contentType !== asset.contentType || other.sizeBytes !== asset.sizeBytes || other.width !== asset.width || other.height !== asset.height))) return fail();
  const refs: AnnouncementRef[] = [], images: string[] = [];
  const announcements: AnnouncementPost[] = array(o.announcements, 500).map(v => {
    const p = obj(v, ['id', 'revision', 'kind', 'category', 'title', 'body', 'visibility'], ['occurrences', 'series', 'poster', 'week', 'images']);
    const variant = p.kind === 'meetings' ? ['occurrences', 'series', 'poster'] : p.kind === 'weekly' ? ['week', 'occurrences'] : p.kind === 'gallery' ? ['images'] : p.kind === 'text' ? [] : fail();
    if ((p.kind === 'meetings' && p.category !== 'SPECIFIC_DAYS') || (p.kind === 'weekly' && p.category !== 'WEEKLY_SCHEDULE') || (p.kind === 'gallery' && p.category !== 'IMAGE') || (p.kind === 'text' && p.category !== 'ANNOUNCEMENT')) return fail();
    obj(p, ['id', 'revision', 'kind', 'category', 'title', 'body', 'visibility', ...variant]);
    const b = obj(p.body, ['en', 'ta']), visibility = obj(p.visibility, ['showFrom', 'showThrough', 'expiresAt']);
    const showFrom = date(visibility.showFrom), showThrough = visibility.showThrough === null ? null : date(visibility.showThrough), expiresAt = visibility.expiresAt === null ? null : timestamp(visibility.expiresAt);
    if ((showThrough === null) !== (expiresAt === null) || (showThrough !== null && (showThrough < showFrom || new Date(Date.parse(showThrough + 'T00:00:00.000Z') + 18.5 * 3600000).toISOString() !== expiresAt))) return fail();
    const common: CommonPost = { id: id(p.id), revision: id(p.revision), title: local(p.title, true), body: { en: doc(b.en, images), ta: doc(b.ta, images) }, visibility: { showFrom, showThrough, expiresAt } };
    if (p.kind === 'text') return { ...common, kind: 'text', category: 'ANNOUNCEMENT' };
    if (p.kind === 'gallery') { const list = array(p.images, 1000, 1).map(v => { const i = obj(v, ['assetId', 'binaryVersion', 'caption', 'alt']); const r = ref({ assetId: i.assetId, binaryVersion: i.binaryVersion }); refs.push(r); return { ...r, caption: local(i.caption), alt: local(i.alt) }; }); return { ...common, kind: 'gallery', category: 'IMAGE', images: list }; }
    const occurrences = array(p.occurrences, 10000).map(occurrence); unique(occurrences.map(i => i.id));
    if (p.kind === 'weekly') { const w = obj(p.week, ['from', 'to']); const from = date(w.from), to = date(w.to); if (from > to || occurrences.some(i => i.date < from || i.date > to)) return fail(); return { ...common, kind: 'weekly', category: 'WEEKLY_SCHEDULE', week: { from, to }, occurrences }; }
    const series: AnnouncementSeries[] = array(p.series, 10000).map(v => { const s = obj(v, ['id', 'title', 'pattern', 'from', 'to', 'nextOccurrenceId']); const from = date(s.from), to = date(s.to); if (from > to) return fail(); return { id: id(s.id), title: local(s.title), pattern: s.pattern === null ? null : local(s.pattern), from, to, nextOccurrenceId: nullableId(s.nextOccurrenceId) }; });
    unique(series.map(s => s.id));
    for (const s of series) if (s.nextOccurrenceId !== null && !occurrences.some(i => i.id === s.nextOccurrenceId && i.seriesId === s.id && !i.cancelled && i.date >= asOfDate)) return fail();
    if (occurrences.some(i => i.seriesId !== null && !series.some(s => s.id === i.seriesId && i.date >= s.from && i.date <= s.to))) return fail();
    const poster = p.poster === null ? null : ref(p.poster); if (poster) refs.push(poster);
    return { ...common, kind: 'meetings', category: 'SPECIFIC_DAYS', occurrences, series, poster };
  });
  unique(announcements.map(p => p.id));
  if (integer(o.itemCount, 0, 500) !== announcements.length || refs.some(r => !assets.some(a => a.id === r.assetId && a.binaryVersion === r.binaryVersion)) || images.some(i => !assets.some(a => a.id === i))) return fail();
  return { format: 'bethel-presenter-announcements', version: 2, sourceId: id(o.sourceId), snapshotId: id(o.snapshotId), generatedAt, branchId: id(o.branchId), branchName: text(o.branchName, 200, 1), timezone: 'Asia/Kolkata', asOfDate, complete: true, itemCount: announcements.length, announcements, assets };
}
