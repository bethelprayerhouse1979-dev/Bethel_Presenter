import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import fs = require('node:fs/promises');
import path = require('node:path');
import { renameWithRetry } from './atomicRename.cjs';
import { getBranchKey, websiteEndpoint } from './branchKey.cjs';
import { parseAnnouncements, parseAnnouncementSnapshot } from '../shared/announcements';
import type { AnnouncementLibrary, AnnouncementSnapshot, AnnouncementSyncResult } from '../shared/announcements';

const maximumBytes = 8 * 1024 * 1024;
const kept = 'The announcements already on this computer were kept.';
const directory = () => path.join(app.getPath('userData'), 'announcements');
const libraryPath = () => path.join(directory(), 'library.json');
let syncing = false;

async function readLibrary(): Promise<AnnouncementLibrary> {
  let raw: string;
  try { raw = await fs.readFile(libraryPath(), 'utf8'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { syncedAt: null, branchName: null, announcements: [] };
    throw new Error('The announcements saved on this computer could not be opened.', { cause: error });
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 || Object.keys(value).length !== 4 ||
        !('syncedAt' in value) || typeof value.syncedAt !== 'string' || Number.isNaN(Date.parse(value.syncedAt)) ||
        !('branchName' in value) || typeof value.branchName !== 'string' || !('announcements' in value)) throw new Error('Invalid announcements file.');
    return { syncedAt: value.syncedAt, branchName: value.branchName, announcements: parseAnnouncements(value.announcements) };
  } catch (error) {
    throw new Error('The announcements saved on this computer are damaged. Sync again to replace them.', { cause: error });
  }
}

async function writeLibrary(library: AnnouncementLibrary): Promise<void> {
  await fs.mkdir(directory(), { recursive: true });
  const temporary = path.join(directory(), `library-${randomUUID()}.tmp`);
  try {
    const handle = await fs.open(temporary, 'wx');
    try { await handle.writeFile(JSON.stringify({ version: 1, ...library }), 'utf8'); await handle.sync(); } finally { await handle.close(); }
    await renameWithRetry(temporary, libraryPath());
  } finally { await fs.rm(temporary, { force: true }); }
}

async function readBody(response: Response): Promise<string> {
  const declared = response.headers.get('content-length');
  if (!response.body || (declared !== null && Number(declared) > maximumBytes)) throw new Error('Unexpected announcement size.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximumBytes) { await reader.cancel(); throw new Error('Unexpected announcement size.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, total));
}

async function download(endpoint: string, key: string): Promise<AnnouncementSnapshot> {
  let response: Response;
  try {
    response = await fetch(new URL('/api/presenter/v1/announcements/snapshot', endpoint), {
      headers: { Accept: 'application/json', Authorization: `Bearer ${key}` }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30_000),
    });
  } catch (error) { throw new Error(`The website could not be reached. Check the internet connection and website address. ${kept}`, { cause: error }); }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401 || response.status === 403) throw new Error(`The branch key was rejected or revoked. Check it with the website Owner. ${kept}`);
    if (response.status === 404) throw new Error(`This website does not offer announcements to Presenter yet. It needs an update first. ${kept}`);
    throw new Error(`The website could not send announcements (HTTP ${response.status}). ${kept}`);
  }
  try {
    if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) throw new Error('Not JSON.');
    return parseAnnouncementSnapshot(JSON.parse(await readBody(response)));
  } catch (error) { throw new Error(`The website sent announcements that Presenter cannot use. ${kept}`, { cause: error }); }
}

export function getAnnouncements(): Promise<AnnouncementLibrary> { return readLibrary(); }

// The website is the only source, so a complete, valid download replaces the local copy in one step.
export async function syncAnnouncements(): Promise<AnnouncementSyncResult> {
  if (syncing) throw new Error('Announcements are already syncing.');
  syncing = true;
  try {
    const endpoint = await websiteEndpoint();
    if (!endpoint) throw new Error('Save the website address in Settings > Sync before syncing announcements.');
    const snapshot = await download(endpoint, await getBranchKey());
    const previous = await readLibrary().catch(() => ({ announcements: [] }));
    const before = new Map(previous.announcements.map((item) => [item.id, JSON.stringify(item)]));
    const library: AnnouncementLibrary = { syncedAt: new Date().toISOString(), branchName: snapshot.branchName, announcements: snapshot.announcements };
    try { await writeLibrary(library); }
    catch (error) { throw new Error(`The announcements were downloaded but could not be saved. ${kept}`, { cause: error }); }
    const added = library.announcements.filter((item) => !before.has(item.id)).length;
    const changed = library.announcements.filter((item) => before.has(item.id) && before.get(item.id) !== JSON.stringify(item)).length;
    return { library, added, changed, removed: before.size - (library.announcements.length - added) };
  } finally { syncing = false; }
}
