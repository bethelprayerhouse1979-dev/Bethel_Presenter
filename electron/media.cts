import { app, BrowserWindow, dialog } from 'electron';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import fs = require('node:fs/promises');
import path = require('node:path');
import { pipeline } from 'node:stream/promises';
import { renameWithRetry } from './atomicRename.cjs';
import { addedServiceSlots, serviceSlots } from '../shared/display';
import type { LogoSettings, MediaItem, MediaLibrary, MediaSyncResult, MediaSyncStage, ServiceSlot } from '../shared/display';
import { getBranchKey, websiteEndpoint } from './branchKey.cjs';
import { fetchMediaManifest, mediaRequest } from './websiteMedia.cjs';
import type { MediaManifest, WebsiteMedia } from './websiteMedia.cjs';

type WebsiteIdentity = { branchId: string; mediaId: string; binaryVersion: string; metadataRevision: string; sha256: string; sizeBytes: number };
type LocalItem = MediaItem & { extension: 'png' | 'jpg' | 'mp4'; bundled: false; website?: WebsiteIdentity };
type DiskLibrary = { version: 1; items: LocalItem[]; assignments: Record<ServiceSlot, string | null>; backgroundId: string | null; logo: LogoSettings; audio: boolean };
const maxSize = 500 * 1024 * 1024;
const bundled: MediaItem[] = [
  { id: 'default-intro', name: 'Intro · English + Tamil', type: 'video', loop: false, bundled: true },
  { id: 'default-outro-loop', name: 'Outro · loop', type: 'video', loop: true, bundled: true },
  { id: 'default-outro-ending', name: 'Outro · ending', type: 'video', loop: false, bundled: true },
  { id: 'service-intro-loop', name: 'Intro · worship loop', type: 'video', loop: true, bundled: true },
  { id: 'service-prayer', name: 'Prayer', type: 'video', loop: true, bundled: true },
  { id: 'service-offering', name: 'Offering', type: 'video', loop: true, bundled: true },
  { id: 'service-announcement', name: 'Announcement', type: 'video', loop: true, bundled: true },
  { id: 'service-testimonies', name: 'Testimonies', type: 'video', loop: true, bundled: true },
  { id: 'service-gods-word', name: "God's Word", type: 'video', loop: true, bundled: true },
  { id: 'service-communion', name: 'Communion', type: 'video', loop: true, bundled: true },
  { id: 'service-dedication', name: 'Child dedication', type: 'video', loop: true, bundled: true },
  { id: 'service-wedding-banns', name: 'Wedding Banns', type: 'video', loop: true, bundled: true },
  { id: 'default-background-image', name: 'Default background', type: 'image', loop: false, bundled: true },
  { id: 'default-background-video', name: 'Default background · video', type: 'video', loop: true, bundled: true },
];
const bundledFiles: Record<string, string> = {
  'default-intro': 'intro.mp4', 'default-outro-loop': 'outro-loop.mp4', 'default-outro-ending': 'outro-ending.mp4',
  'service-intro-loop': 'service-intro-loop.mp4', 'service-prayer': 'prayer-loop.mp4',
  'service-offering': 'offering-loop.mp4', 'service-announcement': 'announcement-loop.mp4',
  'service-testimonies': 'testimonies-loop.mp4', 'service-gods-word': 'gods-word-loop.mp4',
  'service-communion': 'communion-loop.mp4', 'service-dedication': 'child-dedication-loop.mp4',
  'service-wedding-banns': 'wedding-banns-loop.mp4', 'default-background-image': 'default-background.png',
  'default-background-video': 'default-background-video.mp4',
};
const defaultLogo: LogoSettings = { style: 'none', position: 'top-right', onMedia: false };
const emptyAssignments = (): Record<ServiceSlot, string | null> => ({
  intro: 'service-intro-loop', prayer: 'service-prayer', announcement: 'service-announcement', communion: 'service-communion',
  monthlyPromise: null, yearlyPromise: null, specialNotice: null, outro: 'default-outro-loop',
  offering: 'service-offering', testimonies: 'service-testimonies', godsWord: 'service-gods-word',
  dedication: 'service-dedication', weddingBanns: 'service-wedding-banns',
});
const dataDir = () => path.join(app.getPath('userData'), 'media');
const configPath = () => path.join(app.getPath('userData'), 'media-library.json');
const syncJournalPath = () => path.join(app.getPath('userData'), 'media-sync-operation.json');
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isNullableId = (value: unknown): value is string | null => value === null || typeof value === 'string';
const validLogo = (value: unknown): value is LogoSettings => isRecord(value) &&
  (value.style === 'none' || value.style === 'static-red' || value.style === 'static-white' ||
    value.style === 'animated-red' || value.style === 'animated-white') &&
  (value.position === 'top-right' || value.position === 'top-left' || value.position === 'bottom-right' || value.position === 'bottom-left') &&
  typeof value.onMedia === 'boolean';

let library: DiskLibrary = { version: 1, items: [], assignments: emptyAssignments(), backgroundId: 'default-background-image', logo: defaultLogo, audio: false };
let queue: Promise<void> = Promise.resolve();
let syncStage: { token: string; endpoint: string; manifest: MediaManifest; library: string } | null = null;
const deleting = new Set<string>();

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.then(() => undefined, () => undefined);
  return result;
}
function snapshot(): MediaLibrary {
  return structuredClone({ ...library, items: [...bundled, ...library.items] });
}

function itemFor(id: string): MediaItem | undefined {
  return [...bundled, ...library.items].find((item) => item.id === id);
}

function validateLibrary(value: unknown): DiskLibrary {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.items) || value.items.length > 50 ||
      !isRecord(value.assignments) || !isNullableId(value.backgroundId) || !validLogo(value.logo) || typeof value.audio !== 'boolean') {
    throw new Error('Media library settings are invalid or unsupported.');
  }
  const items: LocalItem[] = [];
  for (const item of value.items) {
    if (!isRecord(item) || typeof item.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(item.id) ||
        typeof item.name !== 'string' || !item.name.trim() || item.name.length > 200 ||
        (item.extension !== 'png' && item.extension !== 'jpg' && item.extension !== 'mp4') ||
        item.bundled !== false || typeof item.loop !== 'boolean' ||
        item.type !== (item.extension === 'mp4' ? 'video' : 'image') ||
        items.some((entry) => entry.id === item.id)) throw new Error('Media library settings contain an invalid item.');
    let website: WebsiteIdentity | undefined;
    if (item.website !== undefined) {
      const entry = item.website;
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
      if (!isRecord(entry) || typeof entry.branchId !== 'string' || !uuid.test(entry.branchId) ||
          typeof entry.mediaId !== 'string' || !uuid.test(entry.mediaId) ||
          typeof entry.binaryVersion !== 'string' || !uuid.test(entry.binaryVersion) ||
          typeof entry.metadataRevision !== 'string' || !/^[1-9][0-9]*$/.test(entry.metadataRevision) ||
          typeof entry.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(entry.sha256) ||
          typeof entry.sizeBytes !== 'number' || !Number.isSafeInteger(entry.sizeBytes) || entry.sizeBytes < 12 || entry.sizeBytes > maxSize) {
        throw new Error('Media library settings contain invalid website identity.');
      }
      website = { branchId: entry.branchId, mediaId: entry.mediaId, binaryVersion: entry.binaryVersion,
        metadataRevision: entry.metadataRevision, sha256: entry.sha256, sizeBytes: entry.sizeBytes };
    }
    if (website && items.some((entry) => entry.website?.branchId === website.branchId &&
        entry.website.mediaId === website.mediaId && entry.website.binaryVersion === website.binaryVersion)) {
      throw new Error('Media library settings contain duplicate website versions.');
    }
    items.push({ id: item.id, name: item.name, extension: item.extension, type: item.extension === 'mp4' ? 'video' : 'image',
      loop: item.extension === 'mp4', bundled: false, ...(website ? { website } : {}) });
  }
  const ids = new Set([...bundled, ...items].map((item) => item.id));
  const assignments = emptyAssignments();
  for (const slot of serviceSlots) {
    const stored = value.assignments[slot];
    const id = stored === undefined && addedServiceSlots.includes(slot) ? null : stored;
    if (!isNullableId(id) || (id !== null && !ids.has(id))) throw new Error('Media library contains an invalid assignment.');
    assignments[slot] = id;
  }
  if (value.backgroundId !== null && value.backgroundId !== 'solid-cream' && value.backgroundId !== 'solid-wine' &&
      !ids.has(value.backgroundId)) throw new Error('Media library contains an invalid background.');
  return { version: 1, items, assignments, backgroundId: value.backgroundId, logo: value.logo, audio: value.audio };
}

function validateImageSize(bytes: Buffer, extension: 'png' | 'jpg'): void {
  let width = 0;
  let height = 0;
  if (extension === 'png') {
    if (bytes.length >= 24 && bytes.readUInt32BE(8) === 13 && bytes.toString('ascii', 12, 16) === 'IHDR') {
      width = bytes.readUInt32BE(16);
      height = bytes.readUInt32BE(20);
    }
  } else {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset++] !== 0xff) break;
      while (offset < bytes.length && bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) break;
      const length = bytes.readUInt16BE(offset);
      if (length < 2 || offset + length > bytes.length) break;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc && length >= 7) {
        height = bytes.readUInt16BE(offset + 3);
        width = bytes.readUInt16BE(offset + 5);
        break;
      }
      offset += length;
    }
  }
  if (!width || !height || width > 12000 || height > 12000 || width * height > 40_000_000) {
    throw new Error('Image dimensions are missing or exceed the 40-megapixel and 12000-pixel limits.');
  }
}

export async function initializeMedia(): Promise<void> {
  await fs.mkdir(dataDir(), { recursive: true });
  try {
    library = validateLibrary(JSON.parse(await fs.readFile(configPath(), 'utf8')) as unknown);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('Could not load media library.', { cause: error });
    library = { version: 1, items: [], assignments: emptyAssignments(), backgroundId: 'default-background-image', logo: defaultLogo, audio: false };
  }
  await recoverMediaSync();
  for (const name of await fs.readdir(dataDir())) {
    const match = /^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(png|jpg|mp4)\.deleting$/.exec(name);
    if (!match) continue;
    const staged = path.join(dataDir(), name);
    const item = library.items.find((entry) => entry.id === match[1] && entry.extension === match[2]);
    if (item) {
      const original = path.join(dataDir(), `${item.id}.${item.extension}`);
      try {
        await fs.access(original);
        console.error('Both the original and staged media exist; leaving staged file for inspection:', staged);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        await fs.rename(staged, original);
      }
    } else {
      await fs.rm(staged);
    }
  }
}

type SyncFile = { id: string; extension: LocalItem['extension'] };
async function recoverMediaSync(): Promise<void> {
  let raw: string;
  try { raw = await fs.readFile(syncJournalPath(), 'utf8'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.files) || parsed.files.length > 50) {
    throw new Error('Cannot recover the interrupted media sync. No files were removed.');
  }
  const files: SyncFile[] = [];
  for (const file of parsed.files) {
    if (!isRecord(file) || typeof file.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(file.id) ||
        (file.extension !== 'png' && file.extension !== 'jpg' && file.extension !== 'mp4') ||
        files.some((entry) => entry.id === file.id)) throw new Error('Cannot recover the interrupted media sync. No files were removed.');
    files.push({ id: file.id, extension: file.extension });
  }
  for (const file of files) {
    const final = path.join(dataDir(), `${file.id}.${file.extension}`);
    const temporary = `${final}.syncing`;
    const committed = library.items.some((item) => item.id === file.id && item.extension === file.extension);
    let finalStat;
    let temporaryStat;
    try { finalStat = await fs.stat(final, { bigint: true }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    try { temporaryStat = await fs.stat(temporary, { bigint: true }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    if (committed && !finalStat) {
      if (!temporaryStat) throw new Error('A committed media file is missing. Restore it before continuing.');
      await fs.link(temporary, final);
    } else if (finalStat && temporaryStat &&
        (finalStat.ino === 0n || finalStat.ino !== temporaryStat.ino || finalStat.dev !== temporaryStat.dev)) {
      throw new Error('Cannot safely identify a media sync file for cleanup. No existing file was removed.');
    } else if (!committed && finalStat) {
      if (!temporaryStat) throw new Error('Cannot safely identify a media sync file for cleanup. No existing file was removed.');
      await fs.rm(final);
    }
    await fs.rm(temporary, { force: true });
  }
  await fs.rm(syncJournalPath());
}

async function save(next: DiskLibrary): Promise<void> {
  const temporary = `${configPath()}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, JSON.stringify(next), { encoding: 'utf8', flag: 'wx' });
    await renameWithRetry(temporary, configPath());
    library = next;
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

export function getMediaLibrary(): MediaLibrary { return snapshot(); }

function matchingWebsiteItem(branchId: string, remote: WebsiteMedia): LocalItem | undefined {
  const found = library.items.find((item) => item.website?.branchId === branchId &&
    item.website.mediaId === remote.id && item.website.binaryVersion === remote.binaryVersion);
  if (found && (found.website?.sha256 !== remote.sha256 || found.website.sizeBytes !== remote.sizeBytes ||
      found.extension !== mediaExtension(remote))) {
    throw new Error('The website reused a media version with different content. No media was changed.');
  }
  return found;
}

function mediaExtension(item: WebsiteMedia): LocalItem['extension'] {
  return item.contentType === 'image/png' ? 'png' : item.contentType === 'image/jpeg' ? 'jpg' : 'mp4';
}

async function verifyDownloadedMedia(item: LocalItem, remote: WebsiteMedia): Promise<void> {
  const digest = createHash('sha256');
  let total = 0;
  for await (const chunk of createReadStream(path.join(dataDir(), `${item.id}.${item.extension}`))) {
    if (!Buffer.isBuffer(chunk)) throw new Error('Invalid local media read.');
    total += chunk.length;
    if (total > remote.sizeBytes) throw new Error(`The local copy of ${remote.name} has changed. Remove or restore it before syncing.`);
    digest.update(chunk);
  }
  if (total !== remote.sizeBytes || digest.digest('hex') !== remote.sha256) {
    throw new Error(`The local copy of ${remote.name} has changed. Remove or restore it before syncing.`);
  }
}

export function stageWebsiteMediaSync(): Promise<MediaSyncStage> {
  return serialized(async () => {
    syncStage = null;
    const endpoint = await websiteEndpoint();
    if (!endpoint) throw new Error('Save the website address before syncing media.');
    const manifest = await fetchMediaManifest(endpoint, await getBranchKey());
    const media: MediaSyncStage['media'] = [];
    for (const item of manifest.media) {
      const local = matchingWebsiteItem(manifest.branchId, item);
      if (local) {
        try { await ensureMediaAvailable(local.id); }
        catch (error) { throw new Error(`The downloaded copy of ${item.name} is missing. Remove or restore it before syncing.`, { cause: error }); }
      }
      media.push({ id: item.id, name: item.name, sizeBytes: item.sizeBytes, available: !!local });
    }
    const shortcuts = {} as MediaSyncStage['shortcuts'];
    for (const slot of serviceSlots) {
      const remote = manifest.shortcuts[slot];
      shortcuts[slot] = {
        state: remote.state,
        current: library.assignments[slot] ? itemFor(library.assignments[slot]!)?.name ?? null : null,
        website: manifest.media.find((item) => item.id === remote.mediaId)?.name ?? null,
        mediaId: remote.mediaId,
      };
    }
    const token = randomUUID();
    syncStage = { token, endpoint, manifest, library: JSON.stringify(library) };
    return { token, media, shortcuts, freeSlots: 50 - library.items.length };
  });
}

async function downloadWebsiteMedia(endpoint: string, key: string, remote: WebsiteMedia, file: SyncFile): Promise<void> {
  const temporary = path.join(dataDir(), `${file.id}.${file.extension}.syncing`);
  const handle = await fs.open(temporary, 'wx');
  const digest = createHash('sha256');
  let total = 0;
  try {
    while (total < remote.sizeBytes) {
      const start = total;
      const end = Math.min(start + 3 * 1024 * 1024, remote.sizeBytes) - 1;
      const response = await mediaRequest(endpoint, key,
        `/api/presenter/v1/media/${remote.id}/versions/${remote.binaryVersion}`, 60_000, `bytes=${start}-${end}`);
      const legacy = start === 0 && response.status === 200;
      const expectedLength = legacy ? remote.sizeBytes : end - start + 1;
      const length = response.headers.get('content-length');
      if (!response.body || (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() !== remote.contentType
        || (!legacy && (response.status !== 206 || response.headers.get('content-range') !== `bytes ${start}-${end}/${remote.sizeBytes}`))
        || (length !== null && (!/^\d+$/.test(length) || Number(length) !== expectedLength))) {
        await response.body?.cancel();
        throw new Error(`The download for ${remote.name} has invalid headers.`);
      }
      const reader = response.body.getReader();
      let received = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          received += value.byteLength;
          if (received > expectedLength) { await reader.cancel(); throw new Error(`The download for ${remote.name} is too large.`); }
          digest.update(value);
          await handle.writeFile(value);
        }
      } finally { reader.releaseLock(); }
      if (received !== expectedLength) throw new Error(`The download for ${remote.name} failed its size or integrity check.`);
      total += received;
    }
    if (total !== remote.sizeBytes || digest.digest('hex') !== remote.sha256) {
      throw new Error(`The download for ${remote.name} failed its size or integrity check.`);
    }
    await handle.sync();
  } finally { await handle.close(); }
  const source = await fs.open(temporary, 'r');
  try {
    const bytes = Buffer.alloc(Math.min(total, file.extension === 'jpg' ? 1024 * 1024 : file.extension === 'png' ? 24 : 12));
    if ((await source.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length) throw new Error(`Could not read ${remote.name}.`);
    const valid = file.extension === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : file.extension === 'jpg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : bytes.toString('ascii', 4, 8) === 'ftyp';
    if (!valid) throw new Error(`The downloaded file ${remote.name} does not match its format.`);
    if (file.extension !== 'mp4') validateImageSize(bytes, file.extension);
  } finally { await source.close(); }
  await fs.link(temporary, path.join(dataDir(), `${file.id}.${file.extension}`));
}

export function applyWebsiteMediaSync(token: unknown, mediaIds: unknown, websiteSlots: unknown): Promise<MediaSyncResult> {
  return serialized(async () => {
    const staged = syncStage;
    if (!staged || typeof token !== 'string' || token !== staged.token) throw new Error('The media review has expired. Check the website again.');
    if (JSON.stringify(library) !== staged.library) throw new Error('The local media library changed. Check and review again.');
    if (!Array.isArray(mediaIds) || !mediaIds.every((id: unknown) => typeof id === 'string') ||
        new Set(mediaIds).size !== mediaIds.length || mediaIds.some((id: string) => !staged.manifest.media.some((item) => item.id === id)) ||
        !Array.isArray(websiteSlots) || !websiteSlots.every((slot: unknown) => serviceSlots.some((item) => item === slot)) ||
        new Set(websiteSlots).size !== websiteSlots.length) throw new Error('Invalid media sync selection.');
    const selected = staged.manifest.media.filter((item) => mediaIds.includes(item.id));
    for (const slot of serviceSlots) {
      if (!websiteSlots.includes(slot)) continue;
      const remote = staged.manifest.shortcuts[slot];
      if (remote.state === 'not_managed') throw new Error('The website does not manage that shortcut.');
      if (remote.mediaId && !mediaIds.includes(remote.mediaId)) throw new Error('Select the required media for each website shortcut.');
    }
    if (!mediaIds.length && !websiteSlots.length) throw new Error('Select media or an assignment to apply.');
    const downloads = selected.filter((item) => !matchingWebsiteItem(staged.manifest.branchId, item));
    if (library.items.length + downloads.length > 50) throw new Error('The selected downloads exceed the 50-file gallery limit. Remove local files or select fewer items.');
    const failures: MediaSyncResult['failures'] = [];
    const failed = new Set<string>();
    function recordFailure(item: WebsiteMedia, error: unknown) {
      failed.add(item.id);
      failures.push({ id: item.id, name: item.name, error: error instanceof Error ? error.message : String(error) });
    }
    for (const item of selected) {
      const local = matchingWebsiteItem(staged.manifest.branchId, item);
      if (local) {
        try { await verifyDownloadedMedia(local, item); }
        catch (error) { recordFailure(item, error); }
      }
    }
    const endpoint = await websiteEndpoint();
    if (endpoint !== staged.endpoint) throw new Error('The website address changed. Check and review again.');
    const key = await getBranchKey();
    if (JSON.stringify(await fetchMediaManifest(endpoint, key)) !== JSON.stringify(staged.manifest)) {
      throw new Error('Website media changed since review. Check and review again.');
    }
    const files = downloads.map((item) => ({ id: randomUUID(), extension: mediaExtension(item) }));
    const journal = await fs.open(syncJournalPath(), 'wx');
    try { await journal.writeFile(JSON.stringify({ version: 1, files })); await journal.sync(); }
    catch (error) {
      await journal.close();
      await fs.rm(syncJournalPath(), { force: true });
      throw error;
    }
    await journal.close();
    try {
      for (let index = 0; index < downloads.length; index++) {
        try { await downloadWebsiteMedia(endpoint, key, downloads[index], files[index]); }
        catch (error) { recordFailure(downloads[index], error); }
      }
      if (JSON.stringify(await fetchMediaManifest(endpoint, key)) !== JSON.stringify(staged.manifest)) {
        throw new Error('Website media changed during download. Check and review again.');
      }
      const next = structuredClone(library);
      const localIds = new Map<string, string>();
      for (const item of selected) {
        if (failed.has(item.id)) continue;
        const existing = next.items.find((entry) => entry.website?.branchId === staged.manifest.branchId &&
          entry.website.mediaId === item.id && entry.website.binaryVersion === item.binaryVersion);
        if (existing) {
          existing.name = item.name;
          if (existing.website) existing.website.metadataRevision = item.metadataRevision;
          localIds.set(item.id, existing.id);
        } else {
          const index = downloads.findIndex((entry) => entry.id === item.id);
          const file = files[index];
          next.items.push({ id: file.id, name: item.name, extension: file.extension,
            type: file.extension === 'mp4' ? 'video' : 'image', loop: file.extension === 'mp4', bundled: false,
            website: { branchId: staged.manifest.branchId, mediaId: item.id, binaryVersion: item.binaryVersion,
              metadataRevision: item.metadataRevision, sha256: item.sha256, sizeBytes: item.sizeBytes } });
          localIds.set(item.id, file.id);
        }
      }
      const skippedSlots: ServiceSlot[] = [];
      for (const slot of serviceSlots) {
        if (!websiteSlots.includes(slot)) continue;
        const remote = staged.manifest.shortcuts[slot];
        if (remote.mediaId && !localIds.has(remote.mediaId)) { skippedSlots.push(slot); continue; }
        next.assignments[slot] = remote.mediaId ? localIds.get(remote.mediaId)! : null;
      }
      await save(validateLibrary(next));
      syncStage = null;
      await recoverMediaSync();
      return { library: snapshot(), failures, skippedSlots };
    } catch (error) {
      const applied = files.some((file) => library.items.some((item) => item.id === file.id)) ||
        JSON.stringify(library) !== staged.library;
      try { await recoverMediaSync(); }
      catch (cleanup) {
        throw new AggregateError([error, cleanup], applied
          ? 'Some media changes were saved, but cleanup could not be completed. Restart Presenter before continuing.'
          : 'Media sync failed and cleanup needs a restart. No existing files were intentionally removed.');
      }
      if (applied) {
        syncStage = null;
        throw new Error('Media changes were saved, but sync cleanup failed. Reload the media library before continuing.', { cause: error });
      }
      throw error;
    }
  });
}

export function getMediaItem(id: unknown): MediaItem {
  if (typeof id !== 'string' || deleting.has(id)) throw new Error('This media is unavailable.');
  const item = itemFor(id);
  if (!item) throw new Error('This media is no longer in the library.');
  return structuredClone(item);
}

export function mediaFile(id: string): string {
  const item = getMediaItem(id);
  if (item.bundled) {
    const directory = app.isPackaged ? path.join(process.resourcesPath, 'media') : path.join(app.getAppPath(), 'resources', 'media');
    return path.join(directory, bundledFiles[item.id]);
  }
  const local = library.items.find((entry) => entry.id === id);
  if (!local) throw new Error('This media is no longer in the library.');
  return path.join(dataDir(), `${local.id}.${local.extension}`);
}

export async function ensureMediaAvailable(id: unknown): Promise<MediaItem> {
  const item = getMediaItem(id);
  const stats = await fs.stat(mediaFile(item.id));
  if (!stats.isFile()) throw new Error('The selected media is not a file.');
  return getMediaItem(item.id);
}

export async function importMedia(window: BrowserWindow): Promise<MediaLibrary | null> {
  const choice = await dialog.showOpenDialog(window, {
    title: 'Add media', properties: ['openFile'],
    filters: [{ name: 'Images and MP4 videos', extensions: ['png', 'jpg', 'jpeg', 'mp4'] }],
  });
  if (choice.canceled) return null;
  if (!choice.filePaths[0]) throw new Error('No media file was selected.');
  const file = choice.filePaths[0];
  return serialized(async () => {
    if (library.items.length >= 50) throw new Error('The gallery is full. Delete a local file before adding another.');
    const ext = path.extname(file).toLowerCase();
    const extension = ext === '.png' ? 'png' : ext === '.jpg' || ext === '.jpeg' ? 'jpg' : ext === '.mp4' ? 'mp4' : null;
    if (!extension) throw new Error('Choose a PNG, JPEG or MP4 file.');
    const source = await fs.open(file, 'r');
    let destination: string | null = null;
    try {
      const before = await source.stat();
      if (!before.isFile() || before.size < 12 || before.size > maxSize) throw new Error('Media must be a file between 12 bytes and 500 MB.');
      const bytes = Buffer.alloc(Math.min(before.size, extension === 'jpg' ? 1024 * 1024 : extension === 'png' ? 24 : 12));
      if ((await source.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length) throw new Error('Could not read the media file.');
      const valid = extension === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : extension === 'jpg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
          : bytes.toString('ascii', 4, 8) === 'ftyp';
      if (!valid) throw new Error('The file contents do not match the selected media format.');
      if (extension !== 'mp4') validateImageSize(bytes, extension);
      const id = randomUUID();
      destination = path.join(dataDir(), `${id}.${extension}`);
      await pipeline(source.createReadStream({ start: 0, end: before.size - 1, autoClose: false }), createWriteStream(destination, { flags: 'wx' }));
      const after = await source.stat();
      const copied = await fs.stat(destination);
      if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || copied.size !== before.size) throw new Error('The media changed while importing. Try again.');
      const item: LocalItem = { id, name: path.basename(file).slice(0, 200), extension, type: extension === 'mp4' ? 'video' : 'image', loop: extension === 'mp4', bundled: false };
      await save({ ...library, items: [...library.items, item] });
      destination = null;
      return snapshot();
    } finally {
      await source.close();
      if (destination) await fs.rm(destination, { force: true });
    }
  });
}

export function removeMedia(id: unknown, inUse: (id: string) => boolean): Promise<MediaLibrary> {
  return serialized(async () => {
    if (typeof id !== 'string') throw new Error('Select a media file.');
    const item = library.items.find((entry) => entry.id === id);
    if (!item) throw new Error('Only locally added media can be deleted.');
    if (inUse(id)) throw new Error('This media is in the current or restored output. Select other content and stop output before deleting it.');
    deleting.add(id);
    try {
      const original = path.join(dataDir(), `${item.id}.${item.extension}`);
      const staged = `${original}.deleting`;
      let moved = false;
      try {
        await fs.rename(original, staged);
        moved = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw new Error('Could not close the media file for deletion. Close any previews and try again.', { cause: error });
        }
      }
      const assignments = { ...library.assignments };
      for (const slot of serviceSlots) if (assignments[slot] === id) assignments[slot] = null;
      try {
        await save({ ...library, items: library.items.filter((entry) => entry.id !== id), assignments,
          backgroundId: library.backgroundId === id ? null : library.backgroundId });
      } catch (error) {
        if (moved) {
          try { await fs.rename(staged, original); }
          catch (restoreError) { throw new AggregateError([error, restoreError], 'Could not save deletion or restore the media file. Restart the app to recover it.'); }
        }
        throw error;
      }
      if (moved) {
        try { await fs.rm(staged); }
        catch (error) { throw new Error('Media was removed from the library, but file cleanup failed. Restart the app to retry cleanup.', { cause: error }); }
      }
      return snapshot();
    } finally { deleting.delete(id); }
  });
}

export function assignMedia(slot: unknown, id: unknown, expectedId: unknown): Promise<MediaLibrary> {
  return serialized(async () => {
    const selectedSlot = serviceSlots.find((entry) => entry === slot);
    if (!selectedSlot || !isNullableId(id) || !isNullableId(expectedId)) throw new Error('Choose a valid shortcut and media.');
    if (library.assignments[selectedSlot] !== expectedId) {
      throw new Error('This shortcut changed since it was reviewed. Reopen Media and review the current assignment.');
    }
    if (id !== null) await ensureMediaAvailable(id);
    if (id === expectedId) return snapshot();
    await save({ ...library, assignments: { ...library.assignments, [selectedSlot]: id } });
    return snapshot();
  });
}

export function setBackground(id: unknown): Promise<MediaLibrary> {
  return serialized(async () => {
    if (!isNullableId(id)) throw new Error('Choose a valid slide background.');
    if (id !== null && id !== 'solid-cream' && id !== 'solid-wine') await ensureMediaAvailable(id);
    await save({ ...library, backgroundId: id });
    return snapshot();
  });
}

export function setOptions(logo: unknown, audio: unknown): Promise<MediaLibrary> {
  return serialized(async () => {
    if (!validLogo(logo) || typeof audio !== 'boolean') throw new Error('Invalid media output settings.');
    await save({ ...library, logo: { ...logo }, audio });
    return snapshot();
  });
}
