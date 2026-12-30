import { app, nativeImage } from 'electron';
import { createHash, randomUUID } from 'node:crypto';
import fs = require('node:fs/promises');
import path = require('node:path');
import { getBranchKey, websiteEndpoint } from './branchKey.cjs';
import { renameWithRetry } from './atomicRename.cjs';
import { announcementCacheLimit as maxCache, announcementKey, announcementPostAssets, parseAnnouncementDesign, parseAnnouncementSnapshot } from '../shared/announcements';
import type { AnnouncementApplyResult, AnnouncementAsset, AnnouncementCacheMode, AnnouncementDesign, AnnouncementDownloadPlan, AnnouncementDownloadResult, AnnouncementLibrary, AnnouncementSnapshot, AnnouncementStage } from '../shared/announcements';

const maxMetadata = 8 * 1024 * 1024;
const maxOffline = 2 * 1024 * 1024;
const digestPattern = /^[a-f0-9]{64}$/;
const offlinePath = () => path.join(folder(), 'offline.json');
type Offline = Record<string, { title: string; digests: string[] }>;
type Approved = { token: string; postIds: string[]; removals: string[]; fingerprint: string; snapshotId: string };
let approved: Approved | null = null;
let downloading = false;
let shuttingDown = false;
const shutdownAbort = new AbortController();
let downloadAbort: AbortController | null = null;
let downloadFinished: Promise<void> | null = null;
let previewPostId: string | null = null;
let liveDigests: () => string[] = () => [];
const folder = () => path.join(app.getPath('userData'), 'announcements-v2');
const cacheFolder = () => path.join(folder(), 'assets');
const statePath = () => path.join(folder(), 'library.json');
const cacheModePath = () => path.join(folder(), 'cache-mode.json');
type State = { version: 1; snapshots: AnnouncementSnapshot[]; checkedAt: string | null; fingerprint: string | null; designs: Record<string, AnnouncementDesign> };
type Connection = { endpoint: string; key: string; fingerprint: string };
type Candidate = { token: string; snapshot: AnnouncementSnapshot; fingerprint: string };
let candidate: Candidate | null = null;
let queue: Promise<void> = Promise.resolve();
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.then(() => undefined, () => undefined);
  return result;
}
const freshState = (): State => ({ version: 1, snapshots: [], checkedAt: null, fingerprint: null, designs: Object.create(null) as Record<string, AnnouncementDesign> });
const hash = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex');
class AnnouncementAuthorizationError extends Error {}
async function connection(): Promise<Connection> {
  const endpoint = await websiteEndpoint();
  if (!endpoint) throw new Error('Save the website address before checking announcements.');
  const key = await getBranchKey();
  return { endpoint, key, fingerprint: hash(JSON.stringify([endpoint, key])) };
}
async function matches(fingerprint: string | null): Promise<boolean> {
  if (!fingerprint) return false;
  try { return (await connection()).fingerprint === fingerprint; } catch { return false; }
}
async function requireConnection(expected: Connection): Promise<void> {
  if (!(await matches(expected.fingerprint))) { candidate = null; throw new Error('The website connection changed. Check announcements again.'); }
}
async function load(): Promise<State> {
  let bytes: Buffer;
  try {
    const handle = await fs.open(statePath(), 'r');
    try { const stat = await handle.stat(); if (!stat.isFile() || stat.size > 3 * maxMetadata + 2 * 1024 * 1024) throw new Error('Invalid announcement library size.'); bytes = await handle.readFile(); }
    finally { await handle.close(); }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return freshState();
    throw new Error('The announcement library could not be read.', { cause: error });
  }
  try {
    const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    const value = data as Record<string, unknown>;
    if (Object.keys(value).sort().join(',') !== 'checkedAt,designs,fingerprint,snapshots,version' || value.version !== 1 || !Array.isArray(value.snapshots) || value.snapshots.length > 3 ||
        !(value.fingerprint === null || (typeof value.fingerprint === 'string' && digestPattern.test(value.fingerprint))) ||
        !(value.checkedAt === null || (typeof value.checkedAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value.checkedAt) && Number.isFinite(Date.parse(value.checkedAt)) && new Date(value.checkedAt).toISOString() === value.checkedAt)) ||
        !value.designs || typeof value.designs !== 'object' || Array.isArray(value.designs)) throw new Error();
    const designs: Record<string, AnnouncementDesign> = Object.create(null);
    for (const [key, design] of Object.entries(value.designs)) {
      if (key.length > 650) throw new Error();
      designs[key] = parseAnnouncementDesign(design);
    }
    return { version: 1, snapshots: value.snapshots.map(parseAnnouncementSnapshot), checkedAt: value.checkedAt, fingerprint: value.fingerprint, designs };
  } catch (error) { throw new Error('The saved announcement library is invalid. No data was changed.', { cause: error }); }
}
async function persist(state: State, beforeCommit?: () => Promise<void>): Promise<void> {
  const contents = JSON.stringify(state);
  if (Buffer.byteLength(contents, 'utf8') > 3 * maxMetadata + 2 * 1024 * 1024) throw new Error('The announcement library is too large to save safely.');
  await fs.mkdir(folder(), { recursive: true });
  if (!(await fs.lstat(folder())).isDirectory()) throw new Error('The announcement library directory is invalid.');
  const temporary = path.join(folder(), `library-${randomUUID()}.tmp`);
  try {
    const handle = await fs.open(temporary, 'wx', 0o600);
    try { await handle.writeFile(contents, 'utf8'); await handle.sync(); } finally { await handle.close(); }
    if (beforeCommit) await beforeCommit();
    await renameWithRetry(temporary, statePath());
  } finally { await fs.rm(temporary, { force: true }); }
}
async function files(): Promise<{ digest: string; size: number }[]> {
  let entries: import('node:fs').Dirent[];
  try {
    const root = await fs.lstat(folder());
    if (!root.isDirectory()) throw new Error('The announcement library directory is invalid.');
    const cache = await fs.lstat(cacheFolder());
    if (!cache.isDirectory()) throw new Error('The announcement cache directory is invalid.');
    entries = await fs.readdir(cacheFolder(), { withFileTypes: true });
  }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error; }
  const result: { digest: string; size: number }[] = [];
  for (const entry of entries) {
    if (!digestPattern.test(entry.name) || !entry.isFile()) continue;
    const stat = await fs.lstat(path.join(cacheFolder(), entry.name));
    if (stat.isFile()) result.push({ digest: entry.name, size: stat.size });
  }
  return result;
}
async function verifiedFile(asset: AnnouncementAsset): Promise<boolean> {
  const filename = path.join(cacheFolder(), asset.sha256);
  try {
    const stat = await fs.lstat(filename);
    if (!stat.isFile() || stat.size !== asset.sizeBytes) return false;
    const bytes = await fs.readFile(filename);
    return validImage(bytes, asset);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}
async function loadOffline(): Promise<Offline> {
  const result: Offline = Object.create(null) as Offline;
  try {
    const stat = await fs.lstat(offlinePath());
    if (!stat.isFile() || stat.size > maxOffline) throw new Error('Invalid offline list size.');
    const value = JSON.parse(await fs.readFile(offlinePath(), 'utf8')) as { version?: unknown; posts?: unknown };
    if (value.version !== 1 || !value.posts || typeof value.posts !== 'object' || Array.isArray(value.posts)) throw new Error('Invalid offline list.');
    for (const [key, entry] of Object.entries(value.posts as Record<string, { title?: unknown; digests?: unknown }>)) {
      if (key.length > 650 || typeof entry?.title !== 'string' || !Array.isArray(entry.digests) ||
          entry.digests.some((digest) => typeof digest !== 'string' || !digestPattern.test(digest))) throw new Error('Invalid offline entry.');
      result[key] = { title: entry.title, digests: entry.digests as string[] };
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return result;
    // Without this list protected images cannot be identified, so nothing may be removed.
    throw new Error('The offline announcement list is invalid. No images were removed.', { cause: error });
  }
  return result;
}
async function persistOffline(posts: Offline): Promise<void> {
  const contents = JSON.stringify({ version: 1, posts });
  if (Buffer.byteLength(contents, 'utf8') > maxOffline) throw new Error('Too many posts are marked for offline use. Release some first.');
  await fs.mkdir(folder(), { recursive: true });
  const temporary = path.join(folder(), `offline-${randomUUID()}.tmp`);
  try {
    const handle = await fs.open(temporary, 'wx', 0o600);
    try { await handle.writeFile(contents, 'utf8'); await handle.sync(); } finally { await handle.close(); }
    await renameWithRetry(temporary, offlinePath());
  } finally { await fs.rm(temporary, { force: true }); }
}
async function loadCacheMode(): Promise<AnnouncementCacheMode> {
  try {
    const stat = await fs.lstat(cacheModePath());
    if (!stat.isFile() || stat.size > 1024) throw new Error('Invalid cache setting.');
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await fs.readFile(cacheModePath())));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid cache setting.');
    const record = value as Record<string, unknown>;
    if (Object.keys(record).sort().join(',') !== 'mode,version' || record.version !== 1 || (record.mode !== 'persistent' && record.mode !== 'session')) throw new Error('Invalid cache setting.');
    return record.mode;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'persistent';
    throw new Error('The announcement image storage setting could not be read. No automatic cleanup was attempted.', { cause: error });
  }
}
async function persistCacheMode(mode: AnnouncementCacheMode): Promise<void> {
  await fs.mkdir(folder(), { recursive: true });
  if (!(await fs.lstat(folder())).isDirectory()) throw new Error('The announcement library directory is invalid.');
  const temporary = path.join(folder(), `cache-mode-${randomUUID()}.tmp`);
  try {
    const handle = await fs.open(temporary, 'wx', 0o600);
    try { await handle.writeFile(JSON.stringify({ version: 1, mode }), 'utf8'); await handle.sync(); } finally { await handle.close(); }
    await renameWithRetry(temporary, cacheModePath());
  } finally { await fs.rm(temporary, { force: true }); }
}
async function clearSessionImages(): Promise<void> {
  await loadOffline();
  const cached = await files();
  let entries: import('node:fs').Dirent[];
  try { entries = await fs.readdir(cacheFolder(), { withFileTypes: true }); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    entries = [];
  }
  for (const file of cached) await fs.unlink(path.join(cacheFolder(), file.digest));
  for (const entry of entries) {
    if (entry.isFile() && /^download-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.tmp$/.test(entry.name)) {
      await fs.unlink(path.join(cacheFolder(), entry.name));
    }
  }
  await persistOffline(Object.create(null) as Offline);
}
export function initializeAnnouncementCache(): Promise<void> {
  return serialized(async () => { if (await loadCacheMode() === 'session') await clearSessionImages(); });
}
export async function finishAnnouncementSession(): Promise<void> {
  shuttingDown = true;
  shutdownAbort.abort();
  downloadAbort?.abort();
  if (downloadFinished) await downloadFinished;
  await serialized(async () => { if (await loadCacheMode() === 'session') await clearSessionImages(); });
}
export function setAnnouncementCacheMode(value: unknown): Promise<AnnouncementLibrary> {
  return serialized(async () => {
    idle();
    if (value !== 'persistent' && value !== 'session') throw new Error('Invalid announcement image storage setting.');
    const current = await library(await load());
    await persistCacheMode(value);
    return { ...current, cacheMode: value };
  });
}
const postTitle = (post: AnnouncementSnapshot['announcements'][number]): string => post.title.ta || post.title.en || 'Announcement';
async function library(state: State): Promise<AnnouncementLibrary> {
  const cached = await files(), snapshot = state.snapshots[0] ?? null;
  const availableDigests: string[] = [];
  if (snapshot) for (const asset of snapshot.assets) {
    if (!availableDigests.includes(asset.sha256) && cached.some(f => f.digest === asset.sha256) && await verifiedFile(asset)) availableDigests.push(asset.sha256);
  }
  const listed = new Set(snapshot?.announcements.map(p => announcementKey(snapshot, p.id)) ?? []);
  const offline = Object.entries(await loadOffline()).map(([key, entry]) => ({ key, title: entry.title, listed: listed.has(key),
    storedBytes: cached.reduce((n, f) => n + (entry.digests.includes(f.digest) ? f.size : 0), 0) }));
  return { snapshot, checkedAt: state.checkedAt, availableDigests, designs: { ...state.designs }, connectionMatches: await matches(state.fingerprint), cacheBytes: cached.reduce((n, f) => n + f.size, 0), offline, cacheMode: await loadCacheMode() };
}
async function request(c: Connection, pathname: string, timeout: number, accept: string, signal?: AbortSignal): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(new URL(pathname, c.endpoint), { method: 'GET', headers: { Accept: accept, Authorization: `Bearer ${c.key}` }, cache: 'no-store', redirect: 'error', signal: AbortSignal.any([shutdownAbort.signal, AbortSignal.timeout(timeout), ...(signal ? [signal] : [])]) });
  } catch { throw new Error('The website announcement service could not be reached. Cached data was preserved.'); }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new AnnouncementAuthorizationError('The branch key was rejected or revoked. Cached announcements were preserved.');
    if (response.status === 404 || response.status === 410) throw new Error('The website announcement endpoint or image is unavailable. It may have expired: check the website again, apply, then download.');
    if (response.status === 409) throw new Error('This website image version has expired or changed. Check the website again, apply, then download.');
    if (response.status === 429) throw new Error(`The website is throttling announcement requests${response.headers.get('retry-after') ? ` (retry after ${response.headers.get('retry-after')!.slice(0, 100)})` : ''}.`);
    throw new Error(`The website announcement request failed (HTTP ${response.status}). Cached data was preserved.`);
  }
  return response;
}
async function readBounded(response: Response, limit: number): Promise<Buffer> {
  const declared = response.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) throw new Error('The website response exceeds the announcement size limit.');
  if (!response.body) throw new Error('The website returned an empty announcement response.');
  const reader = response.body.getReader(), chunks: Buffer[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      total += value.byteLength; if (total > limit) { await reader.cancel(); throw new Error('The website response exceeds the announcement size limit.'); }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  if (!total || (declared !== null && Number(declared) !== total)) throw new Error('The website returned an incomplete announcement response.');
  return Buffer.concat(chunks, total);
}
async function fetchSnapshot(c: Connection): Promise<AnnouncementSnapshot> {
  await requireConnection(c);
  const response = await request(c, '/api/presenter/v2/announcements/snapshot', 60_000, 'application/json');
  if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) throw new Error('The website did not return an announcement JSON snapshot.');
  const bytes = await readBounded(response, maxMetadata);
  let raw: unknown;
  try { raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw new Error('The announcement snapshot is not valid UTF-8 JSON.'); }
  const snapshot = parseAnnouncementSnapshot(raw);
  await requireConnection(c);
  return snapshot;
}
function sameSnapshot(a: AnnouncementSnapshot, b: AnnouncementSnapshot): boolean {
  const { snapshotId: _a, generatedAt: _b, ...first } = a;
  const { snapshotId: _c, generatedAt: _d, ...second } = b;
  return JSON.stringify(first) === JSON.stringify(second);
}
function imageDimensions(bytes: Buffer, type: AnnouncementAsset['contentType']): { width: number; height: number } | null {
  if (type === 'image/png') {
    if (bytes.length < 24 || !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) || bytes.toString('ascii', 12, 16) !== 'IHDR') return null;
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let p = 2;
  while (p + 3 < bytes.length) {
    if (bytes[p++] !== 0xff) return null;
    while (p < bytes.length && bytes[p] === 0xff) p++;
    const marker = bytes[p++];
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (p + 2 > bytes.length) return null;
    const len = bytes.readUInt16BE(p); if (len < 2 || p + len > bytes.length) return null;
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      if (len < 7) return null;
      return { height: bytes.readUInt16BE(p + 3), width: bytes.readUInt16BE(p + 5) };
    }
    p += len;
  }
  return null;
}
function validImage(bytes: Buffer, asset: AnnouncementAsset): boolean {
  if (bytes.length !== asset.sizeBytes || hash(bytes) !== asset.sha256) return false;
  const dimensions = imageDimensions(bytes, asset.contentType);
  if (!dimensions || dimensions.width !== asset.width || dimensions.height !== asset.height || dimensions.width * dimensions.height > 40000000) return false;
  try { const image = nativeImage.createFromBuffer(bytes); const size = image.getSize(); return !image.isEmpty() && size.width === asset.width && size.height === asset.height; } catch { return false; }
}
async function fetchAsset(c: Connection, asset: AnnouncementAsset, signal: AbortSignal): Promise<Buffer> {
  const url = `/api/presenter/v2/announcements/assets/${encodeURIComponent(asset.id)}/versions/${encodeURIComponent(asset.binaryVersion)}`;
  const response = await request(c, url, 120_000, asset.contentType, signal);
  if ((response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() !== asset.contentType) throw new Error('The attachment has an unexpected content type.');
  let bytes: Buffer;
  try { bytes = await readBounded(response, asset.sizeBytes); }
  catch (error) {
    if (error instanceof Error && /announcement/.test(error.message)) throw error;
    throw new Error('The image download was interrupted. Download the selection again to retry.', { cause: error });
  }
  if (!validImage(bytes, asset)) throw new Error('The attachment failed its size, digest, image type or dimensions check.');
  return bytes;
}
function protectedDigests(state: State, offline: Offline): Set<string> {
  const snapshot = state.snapshots[0];
  const preview = snapshot?.announcements.find(p => p.id === previewPostId);
  return new Set([...liveDigests(), ...Object.values(offline).flatMap(entry => entry.digests),
    ...(snapshot && preview ? announcementPostAssets(snapshot, preview).map(a => a.sha256) : [])]);
}
function selection(state: State, postIds: unknown): { posts: AnnouncementSnapshot['announcements']; assets: AnnouncementAsset[] } {
  const snapshot = state.snapshots[0];
  if (!snapshot || !Array.isArray(postIds) || !postIds.length || postIds.length > 500 ||
      postIds.some(id => !snapshot.announcements.some(p => p.id === id))) throw new Error('Select current announcements before downloading.');
  const posts = snapshot.announcements.filter(p => postIds.includes(p.id));
  const assets = new Map(posts.flatMap(p => announcementPostAssets(snapshot, p)).map(a => [a.sha256, a]));
  return { posts, assets: [...assets.values()] };
}
const megabytes = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
async function capacity(state: State, assets: AnnouncementAsset[]) {
  const cached = await files(), offline = await loadOffline();
  const missing: AnnouncementAsset[] = [];
  for (const asset of assets) if (!cached.some(f => f.digest === asset.sha256) || !(await verifiedFile(asset))) missing.push(asset);
  const keep = protectedDigests(state, offline);
  for (const asset of assets) keep.add(asset.sha256);
  const replaced = new Set(missing.map(a => a.sha256));
  const used = cached.reduce((n, f) => n + (replaced.has(f.digest) ? 0 : f.size), 0);
  const downloadBytes = missing.reduce((n, a) => n + a.sizeBytes, 0);
  const listed = new Set(state.snapshots[0]?.assets.map(a => a.sha256) ?? []);
  const candidates: { digest: string; size: number; rank: number; time: number }[] = [];
  for (const file of cached) if (!keep.has(file.digest)) {
    candidates.push({ ...file, rank: listed.has(file.digest) ? 1 : 0, time: (await fs.lstat(path.join(cacheFolder(), file.digest))).mtimeMs });
  }
  candidates.sort((a, b) => a.rank - b.rank || a.time - b.time);
  const removals: string[] = [];
  let removeBytes = 0;
  for (const file of candidates) {
    if (used - removeBytes + downloadBytes <= maxCache) break;
    removals.push(file.digest); removeBytes += file.size;
  }
  const protectedBytes = cached.reduce((n, f) => n + (keep.has(f.digest) && !replaced.has(f.digest) ? f.size : 0), 0);
  const excess = used - removeBytes + downloadBytes - maxCache;
  const reason = excess <= 0 ? null : `This selection does not fit by ${megabytes(excess)}. It needs ${megabytes(downloadBytes)} of new images, ` +
    `and ${megabytes(protectedBytes)} of the ${megabytes(maxCache)} cache holds images protected by Live, Preview, offline marks or this selection. ` +
    'Select fewer posts, or release offline posts you no longer need.';
  return { cached, missing, removals: reason ? [] : removals, removeBytes: reason ? 0 : removeBytes, downloadBytes, protectedBytes, reason };
}
function idle(): void {
  if (downloading) throw new Error('Announcement images are downloading. Wait for that to finish.');
}
export function setAnnouncementProtection(provider: () => string[]): void { liveDigests = provider; }
export function setAnnouncementPreview(postId: unknown): void { previewPostId = typeof postId === 'string' && postId ? postId : null; }
export function planAnnouncementDownload(postIds: unknown): Promise<AnnouncementDownloadPlan> {
  return serialized(async () => {
    idle(); approved = null;
    const state = await load();
    if (!(await matches(state.fingerprint))) throw new Error('The website connection no longer matches this announcement library. Check the website first.');
    const { posts, assets } = selection(state, postIds);
    const result = await capacity(state, assets);
    const token = !result.reason && result.missing.length ? randomUUID() : null;
    if (token) approved = { token, postIds: posts.map(p => p.id), removals: result.removals, fingerprint: state.fingerprint!, snapshotId: state.snapshots[0].snapshotId };
    return { token, postCount: posts.length, imageCount: assets.length, presentCount: assets.length - result.missing.length,
      downloadCount: result.missing.length, downloadBytes: result.downloadBytes, removeCount: result.removals.length, removeBytes: result.removeBytes,
      cacheBytes: result.cached.reduce((n, f) => n + f.size, 0), protectedBytes: result.protectedBytes, limitBytes: maxCache,
      fits: !result.reason, reason: result.reason };
  });
}
async function store(c: Connection, asset: AnnouncementAsset, bytes: Buffer, plan: Approved, selected: AnnouncementAsset[]): Promise<void> {
  await requireConnection(c);
  const state = await load(), offline = await loadOffline();
  await fs.mkdir(cacheFolder(), { recursive: true });
  const cached = await files();
  const keep = () => { const set = protectedDigests(state, offline); for (const item of selected) set.add(item.sha256); return set; };
  const current = keep();
  let used = cached.reduce((n, f) => n + (f.digest === asset.sha256 ? 0 : f.size), 0);
  const removable = cached.filter(f => plan.removals.includes(f.digest) && !current.has(f.digest))
    .sort((a, b) => plan.removals.indexOf(a.digest) - plan.removals.indexOf(b.digest));
  if (used - removable.reduce((n, f) => n + f.size, 0) + bytes.length > maxCache) throw new Error('There is no room without removing protected or unapproved images. Review the download size again.');
  // Removal happens only once the replacement image is already downloaded and verified.
  for (const file of removable) {
    if (used + bytes.length <= maxCache) break;
    if (keep().has(file.digest)) continue;
    await fs.unlink(path.join(cacheFolder(), file.digest)); used -= file.size;
  }
  if (used + bytes.length > maxCache) throw new Error('There is no room without removing protected images. Review the download size again.');
  const temp = path.join(cacheFolder(), `download-${randomUUID()}.tmp`);
  try {
    const handle = await fs.open(temp, 'wx', 0o600);
    try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
    await renameWithRetry(temp, path.join(cacheFolder(), asset.sha256));
  } finally { await fs.rm(temp, { force: true }); }
}
// Network time stays outside the queue so Go Live and library reads are never held by a download.
export async function downloadAnnouncementImages(token: unknown, progress?: (message: string) => void): Promise<AnnouncementDownloadResult> {
  const prepared = await serialized(async () => {
    idle();
    if (shuttingDown) throw new Error('Presenter is closing. The image download was cancelled.');
    const plan = approved;
    approved = null;
    if (!plan || token !== plan.token) throw new Error('Review the download size again.');
    const state = await load(), c = await connection();
    if (c.fingerprint !== plan.fingerprint || state.fingerprint !== plan.fingerprint || state.snapshots[0]?.snapshotId !== plan.snapshotId) throw new Error('Announcements or the connection changed. Review the download size again.');
    const { posts, assets } = selection(state, plan.postIds);
    const result = await capacity(state, assets);
    if (result.reason) throw new Error(result.reason);
    if (result.removals.some(digest => !plan.removals.includes(digest))) throw new Error('The images to remove have changed. Review the download size again.');
    // Left behind only when the app was closed during a previous write.
    for (const name of await fs.readdir(cacheFolder()).catch(() => [] as string[])) {
      if (/^download-[0-9a-f-]{36}\.tmp$/.test(name)) await fs.rm(path.join(cacheFolder(), name), { force: true });
    }
    if (shuttingDown) throw new Error('Presenter is closing. The image download was cancelled.');
    downloading = true;
    const abort = new AbortController();
    downloadAbort = abort;
    let finish!: () => void;
    downloadFinished = new Promise<void>((resolve) => { finish = resolve; });
    return { c, plan, assets, posts, missing: result.missing, snapshot: state.snapshots[0], abort, finish };
  });
  const { c, plan, assets, posts, missing, snapshot, abort, finish } = prepared;
  const failures: AnnouncementDownloadResult['failures'] = [];
  const report = (message: string): void => { try { progress?.(message); } catch { /* A closed controller must not interrupt storage. */ } };
  let downloaded = 0;
  try {
    for (const [index, asset] of missing.entries()) {
      if (abort.signal.aborted) throw new Error('Presenter is closing. The image download was cancelled.');
      const label = `Downloading image ${index + 1} of ${missing.length}`;
      report(`${label}…`);
      try {
        await requireConnection(c);
        const bytes = await fetchAsset(c, asset, abort.signal);
        if (abort.signal.aborted) throw new Error('Presenter is closing. The image download was cancelled.');
        await serialized(() => store(c, asset, bytes, plan, assets));
        downloaded++;
      } catch (error) {
        if (abort.signal.aborted) throw new Error('Presenter is closing. The image download was cancelled.');
        if (error instanceof AnnouncementAuthorizationError) throw error;
        await requireConnection(c);
        const owner = posts.find(p => announcementPostAssets(snapshot, p).some(a => a.sha256 === asset.sha256));
        failures.push({ assetId: asset.id, title: owner ? postTitle(owner) : asset.id, message: error instanceof Error ? error.message : 'Image download failed.' });
      }
    }
    return await serialized(async () => {
      const state = await load();
      await refreshOffline(state);
      return { library: await library(state), downloaded, failures };
    });
  } finally { downloading = false; downloadAbort = null; downloadFinished = null; finish(); }
}
async function refreshOffline(state: State): Promise<void> {
  const snapshot = state.snapshots[0];
  if (!snapshot) return;
  const offline = await loadOffline(), available = new Set((await library(state)).availableDigests);
  let changed = false;
  for (const post of snapshot.announcements) {
    const entry = offline[announcementKey(snapshot, post.id)];
    const digests = announcementPostAssets(snapshot, post).map(a => a.sha256);
    // The earlier offline copy stays protected until the whole newer set is present.
    if (entry && digests.every(d => available.has(d)) && entry.digests.join() !== digests.join()) {
      offline[announcementKey(snapshot, post.id)] = { title: postTitle(post), digests }; changed = true;
    }
  }
  if (changed) await persistOffline(offline);
}
export function setAnnouncementOffline(key: unknown, keep: unknown): Promise<AnnouncementLibrary> {
  return serialized(async () => {
    if (typeof key !== 'string' || typeof keep !== 'boolean') throw new Error('Invalid offline selection.');
    const state = await load(), snapshot = state.snapshots[0], offline = await loadOffline();
    if (keep) {
      const post = snapshot?.announcements.find(p => announcementKey(snapshot, p.id) === key);
      if (!snapshot || !post) throw new Error('That announcement is not currently listed.');
      const assets = announcementPostAssets(snapshot, post);
      for (const asset of assets) if (!(await verifiedFile(asset))) throw new Error('Download every image in this post before keeping it for offline use.');
      offline[key] = { title: postTitle(post), digests: assets.map(a => a.sha256) };
    } else delete offline[key];
    await persistOffline(offline);
    return library(state);
  });
}
export function getAnnouncements(): Promise<AnnouncementLibrary> { return serialized(async () => library(await load())); }
export function stageAnnouncements(): Promise<AnnouncementStage> {
  return serialized(async () => {
    idle();
    candidate = null;
    const state = await load(), c = await connection(), snapshot = await fetchSnapshot(c);
    const current = state.snapshots[0];
    const same = !!current && current.sourceId === snapshot.sourceId && current.branchId === snapshot.branchId;
    const before = new Map((same ? current.announcements : []).map(p => [p.id, p.revision]));
    const after = new Map(snapshot.announcements.map(p => [p.id, p.revision]));
    const token = randomUUID();
    candidate = { token, snapshot, fingerprint: c.fingerprint };
    return { token, snapshot: structuredClone(snapshot), added: [...after.keys()].filter(id => !before.has(id)).length, updated: [...after].filter(([id, revision]) => before.has(id) && before.get(id) !== revision).length, removed: [...before.keys()].filter(id => !after.has(id)).length, connectionChanged: !same || state.fingerprint !== c.fingerprint };
  });
}
export function applyAnnouncements(token: unknown, confirmEmpty: unknown): Promise<AnnouncementApplyResult> {
  return serialized(async () => {
    idle();
    const staged = candidate;
    if (!staged || typeof token !== 'string' || token !== staged.token) throw new Error('The announcement review is no longer valid. Check again.');
    if (!staged.snapshot.itemCount && confirmEmpty !== true) throw new Error('Confirm the empty announcement snapshot before applying it.');
    try {
      const c = await connection();
      if (c.fingerprint !== staged.fingerprint) throw new Error('The website connection changed. Check announcements again.');
      const current = await fetchSnapshot(c);
      if (!sameSnapshot(current, staged.snapshot)) throw new Error('Website announcements changed since review. Check again.');
      const state = await load();
      const previous = state.snapshots.filter(s => !(s.sourceId === staged.snapshot.sourceId && s.branchId === staged.snapshot.branchId && s.snapshotId === staged.snapshot.snapshotId));
      state.snapshots = [staged.snapshot, ...previous].slice(0, 3);
      state.checkedAt = new Date().toISOString();
      state.fingerprint = c.fingerprint;
      await persist(state, () => requireConnection(c));
      approved = null;
      return { library: await library(state) };
    } finally { candidate = null; }
  });
}
export function saveAnnouncementDesign(postId: unknown, design: unknown): Promise<AnnouncementLibrary> {
  return serialized(async () => {
    const state = await load(), snapshot = state.snapshots[0];
    if (!snapshot || typeof postId !== 'string' || !snapshot.announcements.some(p => p.id === postId)) throw new Error('That announcement is not currently listed.');
    if (!(await matches(state.fingerprint))) throw new Error('The website connection no longer matches this announcement library.');
    state.designs[announcementKey(snapshot, postId)] = parseAnnouncementDesign(design);
    await persist(state);
    return library(state);
  });
}
export function cleanupAnnouncementAssets(inUse: string[]): Promise<AnnouncementLibrary> {
  return serialized(async () => {
    idle();
    if (!Array.isArray(inUse) || inUse.some(d => typeof d !== 'string' || !digestPattern.test(d))) throw new Error('Invalid protected announcement assets.');
    approved = null;
    const state = await load();
    const protectedSet = new Set([...inUse, ...protectedDigests(state, await loadOffline()), ...(state.snapshots[0]?.assets.map(a => a.sha256) ?? []), ...(candidate?.snapshot.assets.map(a => a.sha256) ?? [])]);
    for (const file of await files()) if (!protectedSet.has(file.digest)) {
      const filename = path.join(cacheFolder(), file.digest);
      const stat = await fs.lstat(filename);
      if (stat.isFile()) await fs.unlink(filename);
    }
    return library(state);
  });
}
export async function resolveAnnouncementAsset(digest: string): Promise<{ path: string; contentType: string } | null> {
    // Frozen output must not wait behind network downloads; cache files are immutable and metadata is replaced atomically.
    if (typeof digest !== 'string' || !digestPattern.test(digest)) return null;
    if (!(await files()).some(file => file.digest === digest)) return null;
    const state = await load();
    const assets = [...state.snapshots.flatMap(s => s.assets), ...(candidate?.snapshot.assets ?? [])];
    for (const asset of assets) if (asset.sha256 === digest && await verifiedFile(asset)) return { path: path.join(cacheFolder(), digest), contentType: asset.contentType };
    // Frozen Live can outlast all retained metadata snapshots.
    const filename = path.join(cacheFolder(), digest);
    try {
      const stat = await fs.lstat(filename);
      if (!stat.isFile() || stat.size < 1 || stat.size > 20 * 1024 * 1024) return null;
      const bytes = await fs.readFile(filename);
      if (hash(bytes) !== digest) return null;
      for (const type of ['image/png', 'image/jpeg'] as const) {
        const dimensions = imageDimensions(bytes, type);
        if (dimensions && dimensions.width > 0 && dimensions.height > 0 && dimensions.width * dimensions.height <= 40000000 &&
            validImage(bytes, { id: 'live', binaryVersion: '1', contentType: type, sizeBytes: bytes.length, sha256: digest, ...dimensions })) {
          return { path: filename, contentType: type };
        }
      }
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    return null;
}
