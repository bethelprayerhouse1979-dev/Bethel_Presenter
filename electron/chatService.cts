import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import fs = require('node:fs/promises');
import path = require('node:path');
import { chatText } from '../shared/chat';
import type { ChatMessage, ChatStatus, PhoneChatState } from '../shared/chat';
import { approveChatDevice, changeChatMember, chatAccess, chatDevice, createChatGroup, deleteChatGroup, linkChatDevice, removeInactiveChatDevice, revokeChatDevice, saveChatCode, verifyChatCode } from './chatAccess.cjs';
import { localAddresses } from './localNetwork.cjs';
import { remoteCodeConfigured, verifyRemoteCode } from './remoteAccess.cjs';

const port = 47837;
const session = randomUUID();
const pending = new Map<string, { id: string; name: string; generation: string; expires: number }>();
const attempts = new Map<string, { count: number; until: number }>();
const online = new Map<string, number>();
const rates = new Map<string, number[]>();
const messages = new Map<string, ChatMessage[]>();
const cutoffs = new Map<string, number>();
let nextId = 1;
let server: Server | null = null;
let address: string | null = null;
let transition = false;
let serviceError: string | null = null;
let notify: () => void = () => {};
let operationQueue: Promise<void> = Promise.resolve();

const digest = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');
const memberKey = (group: string, device: string) => `${group}:${device}`;
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const result = operationQueue.then(task);
  operationQueue = result.then(() => undefined, () => undefined);
  return result;
}
export function observeChat(onChange: () => void): void { notify = onChange; }
function changed(): void { notify(); }
function prune(): void {
  const now = Date.now();
  let updated = false;
  for (const [key, request] of pending) if (request.expires <= now) { pending.delete(key); updated = true; }
  for (const [key, attempt] of attempts) if (attempt.until <= now) attempts.delete(key);
  for (const [key, seen] of online) if (now - seen > 10_000) { online.delete(key); updated = true; }
  if (updated) changed();
}
export function chatCookieToken(request: IncomingMessage): string | null {
  const values = (request.headers.cookie ?? '').split(';').map((part) => part.trim())
    .filter((part) => part.startsWith('presenter_chat='));
  if (values.length !== 1) return null;
  const value = values[0].slice('presenter_chat='.length);
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}
function headers(response: ServerResponse): void {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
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
async function phoneState(id: string): Promise<PhoneChatState> {
  const access = await chatAccess();
  const device = access.devices.find((item) => item.id === id && item.tokenHash);
  if (!device) throw new Error('Chat access is no longer approved.');
  return { session, groups: access.groups.filter((group) => group.members.includes(id)).map((group) => ({
    id: group.id, name: group.name,
    messages: (messages.get(group.id) ?? []).filter((item) => item.id > (cutoffs.get(memberKey(group.id, id)) ?? 0))
      .map((item) => ({ ...item, mine: item.from === id })),
  })) };
}
function append(groupId: string, from: string, name: string, text: string): void {
  const current = messages.get(groupId) ?? [];
  messages.set(groupId, [...current, { id: nextId++, from, name, text, time: Date.now() }].slice(-200));
  changed();
}
export async function chatStatus(): Promise<ChatStatus> {
  prune();
  const access = await chatAccess();
  return {
    configured: access.configured, running: Boolean(server && address), address,
    url: address ? `http://${address}:${port}/chat` : null, addresses: localAddresses(),
    pending: [...pending.values()].map(({ id, name }) => ({ id, name })),
    devices: access.devices.map(({ id, name, tokenHash, remoteId }) => ({
      id, name, active: Boolean(tokenHash), remoteId, online: Boolean(server && tokenHash && online.has(id)),
    })),
    groups: access.groups.map((group) => ({ ...group, messages: messages.get(group.id) ?? [] })),
    session, error: serviceError,
  };
}
export async function configureChat(code: unknown): Promise<ChatStatus> {
  if (transition) throw new Error('Chat is changing. Try again.');
  transition = true;
  try {
    await serialized(async () => {
      if (await remoteCodeConfigured() && await verifyRemoteCode(code)) throw new Error('The chat code must be different from the Remote code.');
      await saveChatCode(code); pending.clear(); online.clear(); rates.clear(); changed();
    });
  }
  finally { transition = false; }
  return chatStatus();
}
export async function approveChat(id: unknown): Promise<ChatStatus> {
  prune();
  if (!server || transition) throw new Error('Start Chat first.');
  const entry = [...pending.entries()].find(([, item]) => item.id === id);
  if (!entry) throw new Error('This request has expired or was already handled.');
  transition = true;
  try {
    await approveChatDevice(entry[1].generation, entry[1].name, entry[0]);
    pending.delete(entry[0]); changed();
  } finally { transition = false; }
  return chatStatus();
}
export async function denyChat(id: unknown): Promise<ChatStatus> {
  if (transition) throw new Error('Chat is changing. Try again.');
  const entry = [...pending.entries()].find(([, item]) => item.id === id);
  if (!entry) throw new Error('This request has expired or was already handled.');
  pending.delete(entry[0]); changed();
  return chatStatus();
}
export async function revokeChat(id: unknown): Promise<ChatStatus> {
  await serialized(async () => {
    await revokeChatDevice(id);
    if (typeof id === 'string') { online.delete(id); rates.delete(id); }
    changed();
  });
  return chatStatus();
}
export async function removeInactiveChat(id: unknown): Promise<ChatStatus> {
  await serialized(async () => { await removeInactiveChatDevice(id); changed(); });
  return chatStatus();
}
export async function createGroup(name: unknown, memberId: unknown): Promise<ChatStatus> {
  await serialized(async () => {
    const group = await createChatGroup(name, memberId);
    if (typeof memberId === 'string') cutoffs.set(memberKey(group.id, memberId), nextId - 1);
    changed();
  });
  return chatStatus();
}
export async function deleteGroup(id: unknown): Promise<ChatStatus> {
  await serialized(async () => {
    await deleteChatGroup(id);
    if (typeof id === 'string') {
      messages.delete(id);
      for (const key of cutoffs.keys()) if (key.startsWith(`${id}:`)) cutoffs.delete(key);
    }
    changed();
  });
  return chatStatus();
}
export async function changeMember(groupId: unknown, memberId: unknown, add: unknown): Promise<ChatStatus> {
  if (typeof groupId !== 'string' || typeof memberId !== 'string' || typeof add !== 'boolean') throw new Error('Invalid group membership.');
  await serialized(async () => {
    await changeChatMember(groupId, memberId, add);
    const key = memberKey(groupId, memberId);
    if (add) cutoffs.set(key, nextId - 1); else cutoffs.delete(key);
    changed();
  });
  return chatStatus();
}
export async function sendPresenter(groupId: unknown, value: unknown): Promise<ChatStatus> {
  await serialized(async () => {
    if (!server || transition) throw new Error('Chat is off.');
    const text = chatText(value);
    const access = await chatAccess();
    const group = access.groups.find((item) => item.id === groupId);
    if (!group || !group.members.some((id) => access.devices.some((device) => device.id === id && device.tokenHash))) throw new Error('This group has no approved chat members.');
    if (!server || transition) throw new Error('Chat is off.');
    append(group.id, 'presenter', 'Presenter', text);
  });
  return chatStatus();
}
export async function linkRemoteOnThisBrowser(request: IncomingMessage, remoteId: string): Promise<void> {
  if (!server || transition) throw new Error('Turn Chat on before linking this device.');
  const token = chatCookieToken(request);
  if (!token) throw new Error('Approve Chat on this same browser before linking.');
  await linkChatDevice(digest(token), remoteId);
  changed();
}

async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
  headers(response);
  const active = server, host = address;
  if (!host || request.headers.host !== `${host}:${port}`) { json(response, 403, { error: 'Invalid address.' }); return; }
  const url = new URL(request.url ?? '/', `http://${host}:${port}`);
  const pathname = url.pathname;
  if (request.method === 'GET' && (pathname === '/chat' || pathname === '/chat/' || pathname === '/chat/chat.js' || pathname === '/chat/chat.css')) {
    const file = pathname.endsWith('.js') ? 'chat.js' : pathname.endsWith('.css') ? 'chat.css' : 'index.html';
    const contents = await fs.readFile(path.join(__dirname, '..', '..', 'dist', 'chat', file));
    response.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript; charset=utf-8' : file.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/html; charset=utf-8' });
    response.end(contents); return;
  }
  if (request.method === 'POST' && request.headers.origin !== `http://${host}:${port}`) { json(response, 403, { error: 'Invalid request origin.' }); return; }
  if (request.method === 'POST' && pathname === '/chat/api/connect') {
    prune();
    const ip = request.socket.remoteAddress ?? '';
    const attempt = attempts.get(ip);
    if (attempt && attempt.count >= 8) { json(response, 429, { error: 'Too many attempts. Wait a minute and try again.' }); return; }
    if (!attempt && attempts.size >= 256) { json(response, 429, { error: 'Too many connection attempts. Try again later.' }); return; }
    attempts.set(ip, { count: (attempt?.count ?? 0) + 1, until: attempt?.until ?? Date.now() + 60_000 });
    if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) { json(response, 400, { error: 'Invalid request.' }); return; }
    let value: unknown;
    try { value = await body(request); } catch { json(response, 400, { error: 'Invalid request.' }); return; }
    if (!isRecord(value) || Object.keys(value).length !== 2 || typeof value.name !== 'string' || !value.name.trim() ||
        value.name.length > 80 || /[\u0000-\u001f\u007f]/.test(value.name) || typeof value.code !== 'string' || value.code.length > 128) {
      json(response, 400, { error: 'Enter a device name and chat code.' }); return;
    }
    const generation = await verifyChatCode(value.code);
    if (!generation) { json(response, 403, { error: 'Incorrect chat code.' }); return; }
    if (server !== active || !server || transition) { json(response, 503, { error: 'Chat stopped. Try again.' }); return; }
    if (pending.size >= 50) { json(response, 429, { error: 'Too many pending requests. Ask the operator to review them.' }); return; }
    const existing = chatCookieToken(request);
    if (existing && await chatDevice(digest(existing))) { json(response, 409, { error: 'This browser is already approved.' }); return; }
    if (existing) pending.delete(digest(existing));
    const token = randomBytes(32).toString('base64url'), tokenHash = digest(token);
    pending.set(tokenHash, { id: randomUUID(), name: value.name.trim(), generation, expires: Date.now() + 300_000 });
    attempts.delete(ip);
    response.setHeader('Set-Cookie', `presenter_chat=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=315360000`);
    json(response, 200, { state: 'pending' }); changed(); return;
  }
  if (request.method === 'GET' && pathname === '/chat/api/session') {
    prune();
    const token = chatCookieToken(request);
    if (!token) { json(response, 200, { state: 'unpaired' }); return; }
    const hash = digest(token);
    if (await chatDevice(hash)) { json(response, 200, { state: 'approved' }); return; }
    if (pending.has(hash)) { json(response, 200, { state: 'pending' }); return; }
    response.setHeader('Set-Cookie', 'presenter_chat=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    json(response, 200, { state: 'unpaired' }); return;
  }
  if ((request.method === 'GET' && pathname === '/chat/api/state') || (request.method === 'POST' && pathname === '/chat/api/send')) {
    const token = chatCookieToken(request), device = token ? await chatDevice(digest(token)) : null;
    if (!device || !server || server !== active || transition) { json(response, 403, { error: 'Chat access is not approved.' }); return; }
    if (request.method === 'GET') {
      await serialized(async () => {
        if (!await chatDevice(digest(token!))) { json(response, 403, { error: 'Chat access is not approved.' }); return; }
        const state = await phoneState(device.id);
        if (server !== active || transition || !await chatDevice(digest(token!))) { json(response, 403, { error: 'Chat access is not approved.' }); return; }
        const first = !online.has(device.id); online.set(device.id, Date.now()); if (first) changed();
        json(response, 200, state);
      });
      return;
    }
    if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) { json(response, 400, { error: 'Invalid request.' }); return; }
    let value: unknown;
    try { value = await body(request); } catch { json(response, 400, { error: 'Invalid message.' }); return; }
    if (!isRecord(value) || Object.keys(value).length !== 2 || typeof value.groupId !== 'string') { json(response, 400, { error: 'Invalid message.' }); return; }
    const groupId = value.groupId;
    let text: string;
    try { text = chatText(value.text); } catch (error) { json(response, 400, { error: error instanceof Error ? error.message : 'Invalid message.' }); return; }
    await serialized(async () => {
      const access = await chatAccess();
      const authorized = access.devices.some((item) => item.id === device.id && item.tokenHash === digest(token!)) &&
        access.groups.some((group) => group.id === groupId && group.members.includes(device.id));
      if (!authorized || server !== active || transition) { json(response, 403, { error: 'This group is not available.' }); return; }
      const now = Date.now(), recent = (rates.get(device.id) ?? []).filter((time) => now - time < 10_000);
      if (recent.length >= 8) { json(response, 429, { error: 'Too many messages. Wait a few seconds and try again.' }); return; }
      rates.set(device.id, [...recent, now]);
      append(groupId, device.id, device.name, text);
      json(response, 200, { sent: true });
    });
    return;
  }
  json(response, 404, { error: 'Not found.' });
}
export async function startChat(selected: unknown): Promise<ChatStatus> {
  if (server || transition) throw new Error('Chat is already running or changing.');
  if (typeof selected !== 'string' || !localAddresses().includes(selected)) throw new Error('Select an available network address.');
  transition = true;
  const next = createServer((request, response) => {
    void handle(request, response).catch(() => {
      serviceError = 'A chat request failed. Check chat settings and protected storage.'; changed();
      if (!response.headersSent) { headers(response); json(response, 500, { error: 'Chat service error. Check Presenter.' }); }
      else response.destroy();
    });
  });
  next.requestTimeout = 10_000; next.headersTimeout = 10_000;
  try {
    if (!(await chatAccess()).configured) throw new Error('Set a chat code first.');
    await new Promise<void>((resolve, reject) => {
      next.once('error', reject);
      next.listen(port, selected, () => { next.removeListener('error', reject); resolve(); });
    });
    server = next; address = selected; serviceError = null;
    next.on('error', () => {
      if (server !== next) return;
      serviceError = 'Chat stopped because of a network error. Restart Chat and check the network.';
      server = null; address = null; pending.clear(); online.clear(); next.closeAllConnections(); next.close(); changed();
    });
    changed();
  } catch (error) {
    if (next.listening) next.close();
    throw new Error('Could not start Chat. Check the code, selected address, port 47837 and firewall.', { cause: error });
  } finally { transition = false; }
  return chatStatus();
}
export async function stopChat(): Promise<ChatStatus> {
  if (transition) throw new Error('Chat is changing. Try again.');
  if (!server) return chatStatus();
  transition = true;
  const current = server;
  server = null; address = null; pending.clear(); attempts.clear(); online.clear(); rates.clear();
  try {
    current.closeAllConnections();
    await new Promise<void>((resolve, reject) => current.close((error) => error ? reject(error) : resolve()));
    changed();
  } finally { transition = false; }
  return chatStatus();
}
