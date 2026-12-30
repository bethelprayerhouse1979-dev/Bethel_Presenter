import { addedServiceSlots, serviceSlots } from '../shared/display';
import type { ServiceSlot } from '../shared/display';

export type WebsiteMedia = {
  id: string; binaryVersion: string; metadataRevision: string; name: string;
  contentType: 'image/png' | 'image/jpeg' | 'video/mp4'; sizeBytes: number; sha256: string;
};
type WebsiteSlot = {
  state: 'not_managed' | 'unassigned' | 'assigned'; revision: string | null;
  mediaId: string | null; binaryVersion: string | null;
};
export type MediaManifest = {
  format: 'bethel-presenter-media-manifest'; version: 1 | 2 | 3; branchId: string;
  media: WebsiteMedia[]; shortcuts: Record<ServiceSlot, WebsiteSlot>; manifestRevision: string;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const hash = /^[0-9a-f]{64}$/;
const positive = /^[1-9][0-9]*$/;
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const keys = (value: Record<string, unknown>, expected: string[]) =>
  Object.keys(value).sort().join(',') === [...expected].sort().join(',');
const invalid = (): never => { throw new Error('The website media manifest is invalid or unsupported. No media was changed.'); };

function parseManifest(value: unknown): MediaManifest {
  if (!isRecord(value) || !keys(value, ['format', 'version', 'branchId', 'media', 'shortcuts', 'manifestRevision']) ||
      value.format !== 'bethel-presenter-media-manifest' || (value.version !== 1 && value.version !== 2 && value.version !== 3) ||
      typeof value.branchId !== 'string' || !uuid.test(value.branchId) ||
      typeof value.manifestRevision !== 'string' || !hash.test(value.manifestRevision) ||
      !Array.isArray(value.media) || !isRecord(value.shortcuts)) return invalid();
  const sent = serviceSlots.filter((slot) => value.version === 3 ||
    (value.version === 2 ? slot !== 'weddingBanns' : !addedServiceSlots.includes(slot)));
  if (!keys(value.shortcuts, sent)) return invalid();
  const media: WebsiteMedia[] = [];
  const seen = new Set<string>();
  for (const item of value.media) {
    if (!isRecord(item) || !keys(item, ['id', 'binaryVersion', 'metadataRevision', 'name', 'contentType', 'sizeBytes', 'sha256']) ||
        typeof item.id !== 'string' || !uuid.test(item.id) ||
        typeof item.binaryVersion !== 'string' || !uuid.test(item.binaryVersion) ||
        typeof item.metadataRevision !== 'string' || !positive.test(item.metadataRevision) ||
        typeof item.name !== 'string' || !item.name.trim() || item.name.length > 200 || /[\u0000-\u001f\u007f/\\]/.test(item.name) ||
        (item.contentType !== 'image/png' && item.contentType !== 'image/jpeg' && item.contentType !== 'video/mp4') ||
        typeof item.sizeBytes !== 'number' || !Number.isSafeInteger(item.sizeBytes) || item.sizeBytes < 12 || item.sizeBytes > 500 * 1024 * 1024 ||
        typeof item.sha256 !== 'string' || !hash.test(item.sha256) || seen.has(item.id)) return invalid();
    const extension = item.name.split('.').pop()?.toLowerCase();
    if (!item.name.includes('.') || (item.contentType === 'image/png' && extension !== 'png') ||
        (item.contentType === 'image/jpeg' && extension !== 'jpg' && extension !== 'jpeg') ||
        (item.contentType === 'video/mp4' && extension !== 'mp4')) return invalid();
    media.push({ id: item.id, binaryVersion: item.binaryVersion, metadataRevision: item.metadataRevision,
      name: item.name, contentType: item.contentType, sizeBytes: item.sizeBytes, sha256: item.sha256 });
    seen.add(item.id);
  }
  const shortcuts = {} as Record<ServiceSlot, WebsiteSlot>;
  for (const slot of serviceSlots) {
    if (!sent.includes(slot)) {
      shortcuts[slot] = { state: 'not_managed', revision: null, mediaId: null, binaryVersion: null };
      continue;
    }
    const entry = value.shortcuts[slot];
    if (!isRecord(entry) || !keys(entry, ['state', 'revision', 'mediaId', 'binaryVersion'])) return invalid();
    if (entry.state === 'not_managed') {
      if (entry.revision !== null || entry.mediaId !== null || entry.binaryVersion !== null) return invalid();
      shortcuts[slot] = { state: entry.state, revision: null, mediaId: null, binaryVersion: null };
    } else if (entry.state === 'unassigned') {
      if (typeof entry.revision !== 'string' || !positive.test(entry.revision) || entry.mediaId !== null || entry.binaryVersion !== null) return invalid();
      shortcuts[slot] = { state: entry.state, revision: entry.revision, mediaId: null, binaryVersion: null };
    } else if (entry.state === 'assigned') {
      if (typeof entry.revision !== 'string' || !positive.test(entry.revision) ||
          typeof entry.mediaId !== 'string' || typeof entry.binaryVersion !== 'string' ||
          !media.some((item) => item.id === entry.mediaId && item.binaryVersion === entry.binaryVersion)) return invalid();
      shortcuts[slot] = { state: entry.state, revision: entry.revision, mediaId: entry.mediaId, binaryVersion: entry.binaryVersion };
    } else return invalid();
  }
  return { format: value.format, version: value.version, branchId: value.branchId, media, shortcuts, manifestRevision: value.manifestRevision };
}

export async function mediaRequest(endpoint: string, key: string, path: string, timeout: number, range?: string): Promise<Response> {
  const response = await fetch(new URL(path, endpoint), {
    headers: { Authorization: `Bearer ${key}`, ...(range ? { Range: range } : {}) }, cache: 'no-store', redirect: 'error',
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error('The branch key was rejected or revoked. Check it with the website Owner.');
    throw new Error(`Website media request failed (HTTP ${response.status}). No media was changed.`);
  }
  return response;
}

export async function fetchMediaManifest(endpoint: string, key: string): Promise<MediaManifest> {
  const manifest = await requestManifest(endpoint, key, 13);
  // A website without Wedding Banns answers an unknown slot count with version 1.
  return manifest.version === 1 ? requestManifest(endpoint, key, 12) : manifest;
}

async function requestManifest(endpoint: string, key: string, slots: 12 | 13): Promise<MediaManifest> {
  const response = await mediaRequest(endpoint, key, `/api/presenter/v1/media/manifest?slots=${slots}`, 60_000);
  if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '') || !response.body) return invalid();
  const limit = 16 * 1024 * 1024;
  const declared = response.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) return invalid();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) { await reader.cancel(); return invalid(); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, total))) as unknown; }
  catch { return invalid(); }
  return parseManifest(parsed);
}
