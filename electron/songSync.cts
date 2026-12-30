import { branchKeyConfigured, checkWebsiteConnection, getBranchKey, saveBranchKey, saveWebsiteEndpoint, websiteEndpoint } from './branchKey.cjs';
import { stageDownloadedWebsiteSnapshot } from './songs.cjs';
import type { SongStage } from '../shared/songs';

const maxBytes = 64 * 1024 * 1024;

async function readSnapshot(response: Response): Promise<string> {
  const declared = response.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) {
    throw new Error('The complete website snapshot exceeds the 64 MiB limit. No songs were changed.');
  }
  if (!response.body) throw new Error('The website returned an empty song snapshot.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('The complete website snapshot exceeds the 64 MiB limit. No songs were changed.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  if (!total) throw new Error('The website returned an empty song snapshot.');
  try {
    const bytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    if (error instanceof TypeError) throw new Error('The website snapshot is not valid UTF-8.');
    throw error;
  }
}

export async function getWebsiteSyncStatus(): Promise<{ endpoint: string | null; branchKeyConfigured: boolean }> {
  const [endpoint, key] = await Promise.all([websiteEndpoint(), branchKeyConfigured()]);
  return { endpoint, branchKeyConfigured: key };
}

export async function configureWebsiteSync(endpoint: unknown, key: unknown): Promise<{ endpoint: string; branchKeyConfigured: boolean }> {
  if (typeof key !== 'string') throw new Error('The branch key must be text.');
  checkWebsiteConnection(endpoint, key);
  const currentKeyAvailable = await branchKeyConfigured();
  if (key.length === 0 && !currentKeyAvailable) {
    throw new Error('Enter the branch key issued for this Presenter before saving the connection.');
  }
  const savedEndpoint = await saveWebsiteEndpoint(endpoint);
  if (key.length > 0) await saveBranchKey(key);
  return { endpoint: savedEndpoint, branchKeyConfigured: true };
}

export async function stageWebsiteSongSync(): Promise<SongStage> {
  const endpoint = await websiteEndpoint();
  if (!endpoint) throw new Error('Save the website address before syncing songs.');
  const key = await getBranchKey();
  const response = await fetch(new URL('/api/presenter/v1/songs/snapshot', endpoint), {
    method: 'GET',
    headers: { Accept: 'application/json', Authorization: `Bearer ${key}` },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error('The branch key was rejected or revoked. Check it with the website Owner.');
    if (response.status === 413 || response.status === 503) throw new Error('The website could not provide a complete compatible song snapshot. No songs were changed.');
    throw new Error(`Website song download failed (HTTP ${response.status}). No songs were changed.`);
  }
  if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) {
    throw new Error('The website did not return a JSON song snapshot. No songs were changed.');
  }
  return stageDownloadedWebsiteSnapshot(await readSnapshot(response));
}
