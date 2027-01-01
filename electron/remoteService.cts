import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import fs = require('node:fs/promises');
import path = require('node:path');
import { serviceLabels, serviceSlots } from '../shared/display';
import type { ProjectionState, RecentBibleReference, RemoteCommand, RemotePending, RemoteResult, RemoteStatus } from '../shared/display';
import { nextServiceItem, serviceItemShowing, serviceKinds } from '../shared/serviceOrder';
import { songContent } from '../shared/songs';
import { searchText } from '../shared/bibleReference';
import { getServiceOrder } from './serviceOrder.cjs';
import { findInBible, getBibleChapters, getBibleLibrary, getBibleVerses } from './bible.cjs';
import { getSongs } from './songs.cjs';
import { approveRemoteDevice, remoteDeviceForToken, remoteDeviceRole, remoteDevices, remoteGeneration, verifyRemoteCode } from './remoteAccess.cjs';
import { localAddresses } from './localNetwork.cjs';
import { linkRemoteOnThisBrowser } from './chatService.cjs';
import { mirrorEnabled } from './mirrorSetting.cjs';
import { getObsSettings, readObsArtwork } from './obs.cjs';
import { resolveAnnouncementAsset } from './announcements.cjs';
import { getMediaLibrary, mediaFile } from './media.cjs';
import { isObsSlot } from '../shared/obs';
import type { ObsRenderStatus } from '../shared/obs';
import { stageSnapshot, waitForStage, wakeStage } from './stage.cjs';

const port = 47836;
const pendingLifetime = 5 * 60_000;
const pending = new Map<string, RemotePending & { tokenHash: string; generation: string; expires: number }>();
const attempts = new Map<string, { count: number; until: number }>();
const mirrorClients = new Map<string, { lastSeen: number; ok: boolean }>();
const obsReports = new Map<string, { lastSeen: number; status: Exclude<ObsRenderStatus, 'none'> }>();
let server: Server | null = null;
let boundAddress: string | null = null;
let transition = false;
let serviceError: string | null = null;
let stageRequests = 0;
let notify: () => void = () => {};
let getProjection: () => ProjectionState;
let getRecent: () => RecentBibleReference[];
let present: (command: RemoteCommand, authorized: () => Promise<boolean>) => Promise<RemoteResult>;
let mirrorFrame: () => Promise<Buffer | null>;

export class RemoteActionError extends Error {}

export function getObsRenderStatus(slot: unknown): ObsRenderStatus {
  if (!isObsSlot(slot)) throw new Error('Select a valid OBS output.');
  const rank: Record<ObsRenderStatus, number> = { none: 0, inactive: 1, ok: 2, small: 3, overflow: 4, error: 5 };
  let worst: ObsRenderStatus = 'none';
  for (const [key, report] of obsReports) {
    if (Date.now() - report.lastSeen > 10_000) { obsReports.delete(key); continue; }
    if (key.startsWith(`${slot}:`) && rank[report.status] > rank[worst]) worst = report.status;
  }
  return worst;
}

export function remoteAddresses(): string[] {
  return localAddresses();
}

function prune(): void {
  const now = Date.now();
  let changed = false;
  for (const [key, request] of pending) {
    if (request.expires <= now) { pending.delete(key); changed = true; }
  }
  for (const [key, attempt] of attempts) if (attempt.until <= now) attempts.delete(key);
  if (changed) notify();
}

export async function remoteStatus(): Promise<RemoteStatus> {
  prune();
  return {
    running: server !== null && boundAddress !== null,
    address: boundAddress,
    url: boundAddress ? `http://${boundAddress}:${port}/remote` : null,
    addresses: remoteAddresses(),
    pending: [...pending.values()].map(({ id, name }) => ({ id, name })),
    devices: await remoteDevices(),
    mirrorEnabled: mirrorEnabled(),
    error: serviceError,
  };
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function cookieToken(request: IncomingMessage): string | null {
  const values = (request.headers.cookie ?? '').split(';').map((part) => part.trim())
    .filter((part) => part.startsWith('presenter_remote='));
  if (values.length !== 1) return null;
  const token = values[0].slice('presenter_remote='.length);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

function headers(response: ServerResponse): void {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob:; media-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
}

function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

async function body(request: IncomingMessage): Promise<unknown> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += data.length;
    if (size > 2048) throw new Error('Request too large.');
    parts.push(data);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function exactQuery(query: URLSearchParams, names: string[]): boolean {
  const keys = [...query.keys()];
  return keys.length === names.length && names.every((name) => query.getAll(name).length === 1);
}

function referenceNumber(value: string | null, maximum: number): number | null {
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number <= maximum ? number : null;
}

function parseCommand(value: unknown): RemoteCommand | null {
  if (!isRecord(value)) return null;
  const integer = (item: unknown, min: number, max: number): item is number =>
    typeof item === 'number' && Number.isSafeInteger(item) && item >= min && item <= max;
  if (value.kind === 'bible' && Object.keys(value).length === 6 &&
      integer(value.book, 1, 200) && integer(value.chapter, 1, 1000) && integer(value.verse, 1, 10000) &&
      typeof value.primaryId === 'string' && value.primaryId.length > 0 && value.primaryId.length <= 100 &&
      typeof value.secondaryId === 'string' && value.secondaryId.length > 0 && value.secondaryId.length <= 100) {
    return { kind: 'bible', book: value.book, chapter: value.chapter, verse: value.verse,
      primaryId: value.primaryId, secondaryId: value.secondaryId };
  }
  if (value.kind === 'song' && Object.keys(value).length === 4 && typeof value.id === 'string' &&
      value.id.length > 0 && value.id.length <= 200 && integer(value.generation, 0, Number.MAX_SAFE_INTEGER) &&
      integer(value.index, 0, 999)) {
    return { kind: 'song', id: value.id, generation: value.generation, index: value.index };
  }
  const size = Object.keys(value).length;
  if (value.kind === 'output' && size === 2 && (value.action === 'blank' || value.action === 'show')) return { kind: 'output', action: value.action };
  if (value.kind === 'step' && size === 2 && (value.direction === 1 || value.direction === -1)) return { kind: 'step', direction: value.direction };
  if (value.kind === 'service' && size === 2 && typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 100) return { kind: 'service', id: value.id };
  if (value.kind === 'shortcut' && size === 2) {
    const slot = serviceSlots.find((entry) => entry === value.slot);
    if (slot) return { kind: 'shortcut', slot };
  }
  return null;
}

// The media Lower third C may show: only a Live service shortcut, and only when that option is on.
async function lowerThirdMedia(state: ProjectionState) {
  if (state.status !== 'live' || !state.media || !(await getObsSettings()).outputs.C1.serviceMedia) return null;
  return Object.values(getMediaLibrary().assignments).includes(state.media.id) ? state.media : null;
}

async function sendMedia(request: IncomingMessage, response: ServerResponse, id: string): Promise<void> {
  const file = mediaFile(id);
  const { size } = await fs.stat(file);
  const extension = path.extname(file).toLowerCase();
  let start = 0, end = size - 1;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
    if (start > end) { response.writeHead(416, { 'Content-Range': `bytes */${size}` }); response.end(); return; }
    response.statusCode = 206;
    response.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  response.setHeader('Content-Type', extension === '.mp4' ? 'video/mp4' : extension === '.png' ? 'image/png' : 'image/jpeg');
  response.setHeader('Content-Length', end - start + 1);
  response.setHeader('Accept-Ranges', 'bytes');
  response.setHeader('Cache-Control', 'private, max-age=3600');
  // A browser source closing or seeking mid-download is normal.
  await pipeline(createReadStream(file, { start, end }), response).catch(() => undefined);
}

async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
  headers(response);
  const address = boundAddress;
  const activeServer = server;
  if (!address || request.headers.host !== `${address}:${port}`) { json(response, 403, { error: 'Invalid address.' }); return; }
  const target = `http://${address}:${port}${request.url ?? '/'}`;
  if (!request.url?.startsWith('/') || !URL.canParse(target)) { json(response, 400, { error: 'Invalid request.' }); return; }
  const url = new URL(target);
  const pathname = url.pathname;
  if (request.method === 'GET' && (pathname === '/mirror' || pathname === '/mirror/' ||
      pathname === '/mirror-monitor' || pathname === '/mirror/mirror.js' || pathname === '/mirror/mirror.css' ||
      pathname === '/mirror/monitor.js' || pathname === '/mirror/monitor.css')) {
    const file = pathname === '/mirror' || pathname === '/mirror/' ? 'index.html' :
      pathname === '/mirror-monitor' ? 'monitor.html' : pathname.slice('/mirror/'.length);
    const contents = await fs.readFile(path.join(__dirname, '..', '..', 'dist', 'mirror', file));
    response.writeHead(200, { 'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' :
      file.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8' });
    response.end(contents); return;
  }
  if (request.method === 'GET' && pathname === '/mirror/frame') {
    const client = url.searchParams.get('client');
    if ((!client && !exactQuery(url.searchParams, [])) || (client && (!exactQuery(url.searchParams, ['client']) || !/^[a-f0-9]{16}$/.test(client)))) {
      json(response, 400, { error: 'Invalid mirror request.' }); return;
    }
    const now = Date.now();
    for (const [id, info] of mirrorClients) if (now - info.lastSeen > 120_000) mirrorClients.delete(id);
    if (client && !mirrorClients.has(client) && mirrorClients.size >= 32) { json(response, 429, { error: 'Too many mirror sources.' }); return; }
    try {
      const captured = mirrorEnabled() ? await mirrorFrame() : null;
      // Checked again because Mirror can be turned off while a capture is running.
      const frame = mirrorEnabled() ? captured : null;
      if (client) mirrorClients.set(client, { lastSeen: Date.now(), ok: true });
      if (frame === null) {
        const state = getProjection();
        response.writeHead(204, !mirrorEnabled() ? { 'X-Presenter-Mirror': 'disabled' }
          : state.status !== 'stopped' && state.displayId === null ? { 'X-Presenter-Mirror': 'no-projector' } : {});
        response.end(); return;
      }
      response.writeHead(200, { 'Content-Type': 'image/png' }); response.end(frame); return;
    } catch {
      if (client) mirrorClients.set(client, { lastSeen: Date.now(), ok: false });
      json(response, 503, { error: 'Projector capture is unavailable.' }); return;
    }
  }
  if (request.method === 'GET' && pathname === '/mirror/clients') {
    if (!exactQuery(url.searchParams, [])) { json(response, 400, { error: 'Invalid mirror request.' }); return; }
    const now = Date.now();
    for (const [id, info] of mirrorClients) if (now - info.lastSeen > 120_000) mirrorClients.delete(id);
    json(response, 200, [...mirrorClients.values()].map((info) => ({ active: info.ok && now - info.lastSeen <= 5000 }))); return;
  }
  const obsAliases: Record<string, string> = { a: 'A1', b: 'B1', c: 'C1', d: 'D1', e: 'E1', g: 'G1' };
  const obsPath = pathname.slice(1).replace(/\.html$/i, '').toLowerCase();
  const obsSlot = obsAliases[obsPath] ?? obsPath.toUpperCase();
  if (request.method === 'GET' && isObsSlot(obsSlot)) {
    const contents = await fs.readFile(path.join(__dirname, '..', '..', 'dist', 'obs', 'index.html'));
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); response.end(contents); return;
  }
  if (request.method === 'GET' && ['/obs/output.js', '/obs/output.css', '/obs/announcement.js', '/obs/announcement.css', '/obs/Inter-Variable.ttf',   '/obs/BalooThambi2-Variable.ttf', '/obs/announcement-arch.png'].includes(pathname)) {
    const file = pathname.slice('/obs/'.length);
    const contents = await fs.readFile(path.join(__dirname, '..', '..', 'dist', 'obs', file));
      response.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript; charset=utf-8' : file.endsWith('.css') ? 'text/css; charset=utf-8' : file.endsWith('.png') ? 'image/png' : 'font/ttf' });
    response.end(contents); return;
  }
  if (request.method === 'GET' && pathname.startsWith('/obs/announcement-image/')) {
    // Only images of the announcement that is Live right now are reachable over the network.
    const digest = pathname.slice('/obs/announcement-image/'.length), state = getProjection();
    const asset = state.status === 'live' && state.announcement?.slides.some((slide) => slide.imageDigest === digest)
      ? await resolveAnnouncementAsset(digest) : null;
    if (!asset) { json(response, 404, { error: 'Announcement image is not Live.' }); return; }
    response.writeHead(200, { 'Content-Type': asset.contentType }); response.end(await fs.readFile(asset.path)); return;
  }
  if (request.method === 'GET' && pathname.startsWith('/obs/media/')) {
    const media = await lowerThirdMedia(getProjection());
    if (!media || media.id !== pathname.slice('/obs/media/'.length)) { json(response, 404, { error: 'Media is not Live on Lower third C.' }); return; }
    await sendMedia(request, response, media.id); return;
  }
  if (request.method === 'GET' && pathname.startsWith('/obs/art/')) {
    let contents: Buffer;
    try { contents = await readObsArtwork(pathname.slice('/obs/art/'.length)); }
    catch { json(response, 404, { error: 'The OBS artwork is unavailable.' }); return; }
    response.writeHead(200, { 'Content-Type': 'image/png' }); response.end(contents); return;
  }
  if (request.method === 'GET' && pathname === '/obs/api') {
    if (!exactQuery(url.searchParams, ['slot']) || !isObsSlot(url.searchParams.get('slot'))) {
      json(response, 400, { error: 'Invalid OBS output.' }); return;
    }
    const slot = url.searchParams.get('slot');
    if (!isObsSlot(slot)) { json(response, 400, { error: 'Invalid OBS output.' }); return; }
    const settings = await getObsSettings();
    const config = settings.outputs[slot];
    const state = getProjection();
    let primary: string | null = null, secondary: string | null = null, reference: string | null = null;
    const media = slot === 'C1' ? await lowerThirdMedia(state) : null;
    if (media) {
      json(response, 200, { revision: settings.revision, config, visible: true, primary, secondary, reference,
        media: { id: media.id, type: media.type, loop: media.loop, playback: state.playbackId } });
      return;
    }
    if (state.status === 'live' && state.announcement) {
      // Lower third C carries the whole announcement page; every other lower third stays clear.
      const { slides, index, design, branchName } = state.announcement;
      const announcement = slot === 'C1' ? { slide: slides[index], design, branchName, index, total: slides.length } : null;
      json(response, 200, { revision: settings.revision, config, visible: Boolean(announcement), primary, secondary, reference, announcement });
      return;
    }
    if (state.status === 'live' && state.bible?.translations) {
      const translations = state.bible.translations;
      primary = config.bibleLanguage !== 'secondary' ? translations.primary.text : null;
      secondary = config.bibleLanguage !== 'primary' ? translations.secondary.text : null;
      const missing = (config.bibleLanguage !== 'secondary' && !primary) || (config.bibleLanguage !== 'primary' && !secondary);
      if (missing) { primary = null; secondary = null; }
      if (config.reference && !missing) reference = [
        config.bibleLanguage !== 'secondary' ? translations.primary.reference : null,
        config.bibleLanguage !== 'primary' ? translations.secondary.reference : null,
      ].filter(Boolean).join(' / ');
    } else if (state.status === 'live' && !state.bible && !state.media) {
      primary = state.song?.slides[state.song.index]?.text ?? state.text;
      if (config.songLabel && state.song) reference = state.song.slides[state.song.index]?.label || null;
    }
    json(response, 200, { revision: settings.revision, config, visible: Boolean(primary || secondary), primary, secondary, reference });
    return;
  }
  const fonts: Record<string, RegExp> = {
    '/remote/inter.ttf': /^Inter-Variable-[A-Za-z0-9_-]+\.ttf$/,
    '/remote/baloo.ttf': /^BalooThambi2-Variable-[A-Za-z0-9_-]+\.ttf$/,
    '/remote/baloo-classic.ttf': /^BalooThambi-Regular-[A-Za-z0-9_-]+\.ttf$/,
    '/remote/tamil.ttf': /^NotoSansTamil-Variable-[A-Za-z0-9_-]+\.ttf$/,
  };
  if (request.method === 'GET' && (pathname === '/stageview' || pathname === '/stageview/stage.js' || pathname === '/stageview/stage.css')) {
    const file = pathname === '/stageview' ? 'stageview.html' : pathname.slice(1);
    const contents = await fs.readFile(path.join(__dirname, '..', '..', 'dist', file));
    response.writeHead(200, { 'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' :
      file.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8' });
    response.end(contents); return;
  }
  if (request.method === 'GET' && pathname === '/stageview/') { response.writeHead(302, { Location: '/stageview' }); response.end(); return; }
  if (request.method === 'GET' && pathname && (pathname in fonts || pathname === '/remote/logo.png')) {
    const assets = path.join(__dirname, '..', '..', 'dist', 'assets');
    let file = 'logo.png';
    if (pathname in fonts) {
      const matches = (await fs.readdir(assets)).filter((entry) => fonts[pathname].test(entry));
      if (matches.length !== 1) throw new Error('Remote font is unavailable.');
      file = matches[0];
    }
    const contents = await fs.readFile(path.join(assets, file));
    response.writeHead(200, { 'Content-Type': file.endsWith('.ttf') ? 'font/ttf' : 'image/png' });
    response.end(contents); return;
  }
  if (request.method === 'GET' && (pathname === '/remote' || pathname === '/remote/' ||
      pathname === '/remote/remote.js' || pathname === '/remote/remote.css')) {
    const file = pathname === '/remote/remote.js' ? 'remote.js' : pathname === '/remote/remote.css' ? 'remote.css' : 'index.html';
    const contents = await fs.readFile(path.join(__dirname, '..', '..', 'dist', 'remote', file));
    response.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript; charset=utf-8' :
      file.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/html; charset=utf-8' });
    response.end(contents); return;
  }
  if (request.method === 'POST' && request.headers.origin !== `http://${address}:${port}`) {
    json(response, 403, { error: 'Invalid request origin.' }); return;
  }
  if (request.method === 'POST' && pathname === '/remote/api/link-chat') {
    const token = cookieToken(request);
    const device = token ? await remoteDeviceForToken(tokenHash(token)) : null;
    if (!device || server !== activeServer) { json(response, 403, { error: 'Remote access is not approved.' }); return; }
    try { await linkRemoteOnThisBrowser(request, device.id); }
    catch (error) { json(response, 409, { error: error instanceof Error ? error.message : 'Could not link this device.' }); return; }
    json(response, 200, { linked: true }); return;
  }
  if (request.method === 'POST' && pathname === '/obs/status') {
    const slot = url.searchParams.get('slot');
    if (!exactQuery(url.searchParams, ['slot']) || !isObsSlot(slot)) { json(response, 400, { error: 'Invalid OBS output.' }); return; }
    let value: unknown;
    try { value = await body(request); } catch { json(response, 400, { error: 'Invalid report.' }); return; }
    if (!isRecord(value) || Object.keys(value).length !== 2 || typeof value.client !== 'string' ||
        !/^[a-z0-9]{8,32}$/.test(value.client) ||
        (value.status !== 'inactive' && value.status !== 'ok' && value.status !== 'small' && value.status !== 'overflow' && value.status !== 'error')) {
      json(response, 400, { error: 'Invalid report.' }); return;
    }
    getObsRenderStatus(slot);
    const key = `${slot}:${value.client}`;
    if (!obsReports.has(key) && [...obsReports.keys()].filter((entry) => entry.startsWith(`${slot}:`)).length >= 32) {
      json(response, 429, { error: 'Too many OBS source reports.' }); return;
    }
    obsReports.set(key, { lastSeen: Date.now(), status: value.status });
    json(response, 200, { received: true }); return;
  }
  if (request.method === 'GET' && pathname === '/remote/api/stage') {
    const token = cookieToken(request);
    const digest = token ? tokenHash(token) : null;
    if (!digest || !await remoteDeviceRole(digest)) { json(response, 403, { error: 'Device is not approved.' }); return; }
    const known = url.searchParams.get('known') ?? '';
    if (!exactQuery(url.searchParams, ['known']) || known.length > 60) { json(response, 400, { error: 'Invalid request.' }); return; }
    if (stageRequests >= 32) { json(response, 429, { error: 'Too many stage screens.' }); return; }
    stageRequests += 1;
    try { if (!response.destroyed) await waitForStage(known, (callback) => { response.once('close', callback); }); }
    finally { stageRequests -= 1; }
    if (response.destroyed || server !== activeServer) { response.destroy(); return; }
    if (!await remoteDeviceRole(digest) || server !== activeServer) { json(response, 403, { error: 'Device is not approved.' }); return; }
    json(response, 200, stageSnapshot()); return;
  }
  if (request.method === 'POST' && pathname === '/remote/api/present') {
    const token = cookieToken(request);
    if (!token || await remoteDeviceRole(tokenHash(token)) !== 'control') {
      json(response, 403, { error: 'Control permission is required.' }); return;
    }
    if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
      json(response, 400, { error: 'Invalid request.' }); return;
    }
    let value: unknown;
    try { value = await body(request); } catch { json(response, 400, { error: 'Invalid request.' }); return; }
    const command = parseCommand(value);
    if (!command) { json(response, 400, { error: 'Invalid presentation request.' }); return; }
    const authorized = async () => {
      if (server !== activeServer || response.destroyed) return false;
      const role = await remoteDeviceRole(tokenHash(token));
      return server === activeServer && !response.destroyed && role === 'control';
    };
    try {
      const result = await present(command, authorized);
      if (!response.destroyed) json(response, result === 'unknown' ? 202 : 200, { result });
    } catch (error) {
      if (!(error instanceof RemoteActionError)) throw error;
      if (!response.destroyed) json(response, 409, { error: error.message });
    }
    return;
  }
  if (request.method === 'POST' && pathname === '/remote/api/connect') {
    prune();
    const ip = request.socket.remoteAddress ?? '';
    const attempt = attempts.get(ip);
    if (attempt && attempt.count >= 8) { json(response, 429, { error: 'Too many attempts. Wait a minute and try again.' }); return; }
    if (!attempt && attempts.size >= 256) { json(response, 429, { error: 'Too many connection attempts. Try again later.' }); return; }
    attempts.set(ip, { count: (attempt?.count ?? 0) + 1, until: attempt?.until ?? Date.now() + 60_000 });
    if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
      json(response, 400, { error: 'Invalid request.' }); return;
    }
    let value: unknown;
    try { value = await body(request); } catch { json(response, 400, { error: 'Invalid request.' }); return; }
    if (!isRecord(value) || Object.keys(value).length !== 2 || typeof value.name !== 'string' ||
        !value.name.trim() || value.name.trim().length > 80 || typeof value.code !== 'string' || value.code.length > 128) {
      json(response, 400, { error: 'Enter a device name and remote code.' }); return;
    }
    const generation = await verifyRemoteCode(value.code);
    if (!generation) { json(response, 403, { error: 'Incorrect remote code.' }); return; }
    if (!activeServer || server !== activeServer) { json(response, 503, { error: 'The service stopped. Try again.' }); return; }
    if (pending.size >= 50) { json(response, 429, { error: 'Too many pending requests. Ask the laptop operator to review them.' }); return; }
    const existing = cookieToken(request);
    if (existing && await remoteDeviceRole(tokenHash(existing))) {
      json(response, 409, { error: 'This browser is already approved.' }); return;
    }
    if (generation !== await remoteGeneration() || server !== activeServer) {
      json(response, 409, { error: 'The service or code changed. Request access again.' }); return;
    }
    if (existing) pending.delete(tokenHash(existing));
    const token = randomBytes(32).toString('base64url');
    const digest = tokenHash(token);
    pending.set(digest, { id: randomUUID(), name: value.name.trim(), tokenHash: digest, generation, expires: Date.now() + pendingLifetime });
    attempts.delete(ip);
    response.setHeader('Set-Cookie', `presenter_remote=${token}; HttpOnly; SameSite=Strict; Path=/remote; Max-Age=315360000`);
    json(response, 200, { state: 'pending' }); notify(); return;
  }
  if (request.method === 'GET' && pathname === '/remote/api/session') {
    prune();
    const token = cookieToken(request);
    if (!token) { json(response, 200, { state: 'unpaired' }); return; }
    const digest = tokenHash(token);
    const role = await remoteDeviceRole(digest);
    if (role) { json(response, 200, { state: 'approved', role }); return; }
    const requestInfo = pending.get(digest);
    if (requestInfo && requestInfo.generation === await remoteGeneration()) {
      json(response, 200, { state: 'pending' }); return;
    }
    if (requestInfo) { pending.delete(digest); notify(); }
    response.setHeader('Set-Cookie', 'presenter_remote=; HttpOnly; SameSite=Strict; Path=/remote; Max-Age=0');
    json(response, 200, { state: 'unpaired' }); return;
  }
  if (request.method === 'GET' && pathname === '/remote/api/live') {
    const token = cookieToken(request);
    if (!token || !await remoteDeviceRole(tokenHash(token))) { json(response, 403, { error: 'Device is not approved.' }); return; }
    const state = getProjection();
    const order = await getServiceOrder();
    const { assignments } = getMediaLibrary();
    json(response, 200, {
      status: state.status,
      canShow: state.status === 'blank' && state.pending !== null,
      canStep: state.status !== 'stopped' && (state.pending?.kind === 'song' || state.pending?.kind === 'announcement' || state.pending?.kind === 'bible'),
      announcement: state.status === 'live' && state.announcement ? state.announcement.title : null,
      service: { revision: order.revision, current: order.current, next: nextServiceItem(order.items, order.current)?.id ?? null,
        showing: order.items.filter((item) => serviceItemShowing(item, state, assignments)).map((item) => item.id) },
      shortcut: state.status === 'live' && state.media ? serviceSlots.filter((slot) => assignments[slot] === state.media?.id) : [],
      text: state.status === 'live' ? state.bible?.text ?? state.text : null,
      reference: state.status === 'live' ? state.bible?.reference ?? null : null,
      media: state.status === 'live' && state.media ? state.media.name : null,
      bible: state.status === 'live' && state.bible ? { location: state.bible.location ?? null, primaryId: state.bible.primaryId,
        secondaryId: state.bible.secondaryId, text: state.bible.text, reference: state.bible.reference,
        translations: state.bible.translations ?? null } : null,
      song: state.status === 'live' && state.song?.id ? { id: state.song.id, index: state.song.index,
        text: state.song.slides[state.song.index].text, label: state.song.slides[state.song.index].label } : null,
      recent: getRecent(),
    }); return;
  }
  if (request.method === 'GET' && (pathname === '/remote/api/bible' || pathname === '/remote/api/chapters' ||
      pathname === '/remote/api/verses' || pathname === '/remote/api/schedule' || pathname === '/remote/api/song' ||
      pathname === '/remote/api/find' || pathname === '/remote/api/songs' || pathname === '/remote/api/service')) {
    const token = cookieToken(request);
    if (!token || !await remoteDeviceRole(tokenHash(token))) { json(response, 403, { error: 'Device is not approved.' }); return; }
    const authorized = async () => {
      if (server !== activeServer) return false;
      const role = await remoteDeviceRole(tokenHash(token));
      return server === activeServer && role !== null;
    };
    if (pathname === '/remote/api/bible') {
      if (!exactQuery(url.searchParams, [])) { json(response, 400, { error: 'Invalid request.' }); return; }
      const library = await getBibleLibrary();
      const primary = library.editions.find((item) => item.id === library.primaryId && !item.error);
      const secondary = library.editions.find((item) => item.id === library.secondaryId && !item.error);
      if (!library.ready || !primary || !secondary) { json(response, 409, { error: 'Select and confirm both Bibles on the laptop.' }); return; }
      if (!await authorized()) { json(response, 403, { error: 'Device is not approved.' }); return; }
      json(response, 200, { primaryId: primary.id, secondaryId: secondary.id,
        books: primary.books.map((name, index) => ({ number: index + 1, primary: name, secondary: secondary.books[index] ?? '' })) });
      return;
    }
    if (pathname === '/remote/api/chapters' || pathname === '/remote/api/verses') {
      const names = pathname === '/remote/api/chapters' ? ['book', 'primary', 'secondary'] : ['book', 'chapter', 'primary', 'secondary'];
      if (!exactQuery(url.searchParams, names)) { json(response, 400, { error: 'Invalid request.' }); return; }
      const book = referenceNumber(url.searchParams.get('book'), 200);
      const chapter = pathname === '/remote/api/verses' ? referenceNumber(url.searchParams.get('chapter'), 1000) : null;
      if (!book || (pathname === '/remote/api/verses' && !chapter)) { json(response, 400, { error: 'Invalid reference.' }); return; }
      const matches = async () => {
        const library = await getBibleLibrary();
        return library.ready && library.primaryId === url.searchParams.get('primary') && library.secondaryId === url.searchParams.get('secondary');
      };
      if (!await matches()) { json(response, 409, { error: 'The Bibles changed. Reload the book list.' }); return; }
      const items = chapter ? await getBibleVerses(book, chapter) : await getBibleChapters(book);
      if (!await matches()) { json(response, 409, { error: 'The Bibles changed. Reload the book list.' }); return; }
      if (!await authorized()) { json(response, 403, { error: 'Device is not approved.' }); return; }
      json(response, 200, { items }); return;
    }
    if (pathname === '/remote/api/find') {
      const query = url.searchParams.get('q');
      if (!exactQuery(url.searchParams, ['q']) || query === null || query.length > 200) { json(response, 400, { error: 'Type a shorter reference or phrase.' }); return; }
      if (!(await getBibleLibrary()).ready) { json(response, 409, { error: 'Select and confirm both Bibles on the laptop.' }); return; }
      const result = await findInBible(query);
      if (!await authorized()) { json(response, 403, { error: 'Device is not approved.' }); return; }
      json(response, 200, { ...result, matches: result.matches.slice(0, 40) }); return;
    }
    if (pathname === '/remote/api/service') {
      if (!exactQuery(url.searchParams, [])) { json(response, 400, { error: 'Invalid request.' }); return; }
      const order = await getServiceOrder();
      const media = getMediaLibrary();
      if (!await authorized()) { json(response, 403, { error: 'Device is not approved.' }); return; }
      json(response, 200, { revision: order.revision,
        items: order.items.map((item) => ({ id: item.id, kind: item.kind, label: serviceKinds[item.kind], title: item.title })),
        shortcuts: serviceSlots.map((slot) => ({ slot, label: serviceLabels[slot], assigned: media.items.some((item) => item.id === media.assignments[slot]) })) });
      return;
    }
    const library = await getSongs();
    if (pathname === '/remote/api/songs') {
      const query = url.searchParams.get('q');
      if (!exactQuery(url.searchParams, ['q']) || query === null || query.length > 200) { json(response, 400, { error: 'Type a shorter song search.' }); return; }
      const words = searchText(query).split(' ').filter(Boolean);
      const titles: { id: string; title: string }[] = [], lyrics: { id: string; title: string }[] = [];
      for (const song of words.length ? library.songs : []) {
        if (song.hidden) continue;
        const content = songContent(song);
        const names = searchText(`${content.title} ${content.titleTamil ?? ''}`);
        if (words.every((word) => names.includes(word))) titles.push({ id: song.id, title: content.title });
        else {
          const text = searchText(content.slides.map((slide) => slide.text).join(' '));
          if (words.every((word) => text.includes(word))) lyrics.push({ id: song.id, title: content.title });
        }
      }
      const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
      for (const list of [titles, lyrics]) list.sort((left, right) => order.compare(left.title, right.title));
      const total = titles.length + lyrics.length;
      if (!await authorized()) { json(response, 403, { error: 'Device is not approved.' }); return; }
      json(response, 200, { generation: library.generation, total,
        songs: [...titles, ...lyrics.map((song) => ({ ...song, inLyrics: true }))].slice(0, 50) });
      return;
    }
    if (pathname === '/remote/api/schedule') {
      if (!exactQuery(url.searchParams, [])) { json(response, 400, { error: 'Invalid request.' }); return; }
      const songs = new Map(library.songs.map((item) => [item.id, item]));
      if (!await authorized()) { json(response, 403, { error: 'Device is not approved.' }); return; }
      json(response, 200, { generation: library.generation, songs: library.schedule.map((id) => {
        const item = songs.get(id);
        if (!item || item.hidden) throw new Error('Invalid song schedule.');
        return { id, title: songContent(item).title };
      }) }); return;
    }
    if (!exactQuery(url.searchParams, ['id', 'generation'])) { json(response, 400, { error: 'Invalid request.' }); return; }
    const id = url.searchParams.get('id');
    const generationText = url.searchParams.get('generation');
    if (!id || id.length > 200 || !generationText || !/^(0|[1-9]\d*)$/.test(generationText) ||
        !Number.isSafeInteger(Number(generationText))) { json(response, 400, { error: 'Invalid song selection.' }); return; }
    if (Number(generationText) !== library.generation) { json(response, 409, { error: 'The song library changed. Reload it.' }); return; }
    const item = library.songs.find((entry) => entry.id === id && !entry.hidden);
    if (!item) { json(response, 404, { error: 'That song is no longer in the library.' }); return; }
    const content = songContent(item);
    if (!await authorized()) { json(response, 403, { error: 'Device is not approved.' }); return; }
    json(response, 200, { id, generation: library.generation, title: content.title,
      slides: content.slides.map((slide) => ({ label: slide.label, text: slide.text })) });
    return;
  }
  json(response, 404, { error: 'Not found.' });
}

export async function startRemote(address: unknown, currentProjection: () => ProjectionState,
  recent: () => RecentBibleReference[],
  onPresent: (command: RemoteCommand, authorized: () => Promise<boolean>) => Promise<RemoteResult>,
  onMirrorFrame: () => Promise<Buffer | null>, onChange: () => void): Promise<RemoteStatus> {
  if (server || transition) throw new Error('The remote service is already running or changing.');
  if (typeof address !== 'string' || !remoteAddresses().includes(address)) throw new Error('Select an available local network address.');
  transition = true;
  notify = onChange;
  getProjection = currentProjection;
  getRecent = recent;
  present = onPresent;
  mirrorFrame = onMirrorFrame;
  const next = createServer((request, response) => {
    void handle(request, response).catch(() => {
      serviceError = 'A remote request failed. Check Presenter remote settings and protected storage.';
      notify();
      if (!response.headersSent) { headers(response); json(response, 500, { error: 'Remote service error. Check Presenter.' }); }
      else response.destroy();
    });
  });
  next.requestTimeout = 10_000;
  next.headersTimeout = 10_000;
  try {
    await remoteGeneration();
    await new Promise<void>((resolve, reject) => {
      next.once('error', reject);
      next.listen(port, address, () => { next.removeListener('error', reject); resolve(); });
    });
    server = next;
    boundAddress = address;
    serviceError = null;
    next.on('error', () => {
      if (server !== next) return;
      serviceError = 'The remote service encountered an error and stopped. Restart it and check the network.';
      server = null; boundAddress = null; pending.clear(); mirrorClients.clear(); obsReports.clear(); next.closeAllConnections(); next.close(); notify();
    });
    notify();
    return await remoteStatus();
  } catch (error) {
    if (next.listening) next.close();
    throw new Error('Could not start the remote service. Check the selected address, port and Windows firewall.', { cause: error });
  } finally { transition = false; }
}

export async function stopRemote(): Promise<RemoteStatus> {
  if (transition) throw new Error('The remote service is changing. Try again.');
  if (!server) return remoteStatus();
  transition = true;
  const current = server;
  server = null; boundAddress = null; pending.clear(); attempts.clear(); mirrorClients.clear(); obsReports.clear();
  wakeStage();
  try {
    current.closeAllConnections();
    await new Promise<void>((resolve, reject) => current.close((error) => error ? reject(error) : resolve()));
    notify();
    return await remoteStatus();
  } finally { transition = false; }
}

export async function approveRequest(id: unknown, role: unknown): Promise<RemoteStatus> {
  prune();
  if (transition) throw new Error('The remote service is changing. Try again.');
  if (!server) throw new Error('Start the remote service first.');
  if (typeof id !== 'string' || (role !== 'control' && role !== 'view')) throw new Error('Invalid approval.');
  const request = [...pending.values()].find((item) => item.id === id);
  if (!request) throw new Error('This request has expired or was already handled.');
  transition = true;
  try {
    await approveRemoteDevice(request.generation, { id: request.id, name: request.name, role }, request.tokenHash);
    pending.delete(request.tokenHash);
    notify();
    return await remoteStatus();
  } finally { transition = false; }
}

export function denyRequest(id: unknown): void {
  if (typeof id !== 'string') throw new Error('Invalid request.');
  const entry = [...pending.entries()].find(([, request]) => request.id === id);
  if (!entry) throw new Error('This request has expired or was already handled.');
  pending.delete(entry[0]); notify();
}

export function remoteAccessChanged(): void {
  pending.clear();
  wakeStage();
  notify();
}
