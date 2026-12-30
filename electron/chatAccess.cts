import { app, safeStorage } from 'electron';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import fs = require('node:fs/promises');
import path = require('node:path');

export interface StoredChatDevice {
  id: string;
  name: string;
  tokenHash: string | null;
  remoteId: string | null;
}
export interface StoredChatGroup { id: string; name: string; members: string[] }
interface RecordV1 { version: 1; generation: string; code: string; devices: StoredChatDevice[]; groups: StoredChatGroup[] }

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hash = /^[a-f0-9]{64}$/;
const folder = () => path.join(app.getPath('userData'), 'chat-access');
const recordPath = () => path.join(folder(), 'access.bin');
let queue: Promise<void> = Promise.resolve();

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.then(() => undefined, () => undefined);
  return result;
}
function secure(): void {
  if (process.platform !== 'win32' || !safeStorage.isEncryptionAvailable()) throw new Error('Windows secure storage is unavailable. Chat access cannot be saved.');
}
function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
function codeValid(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 4 && value.length <= 128 && value.trim().length > 0;
}
function nameValid(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value);
}
function parse(value: string): RecordV1 {
  const parsed: unknown = JSON.parse(value);
  if (!record(parsed) || Object.keys(parsed).length !== 5 || parsed.version !== 1 ||
      typeof parsed.generation !== 'string' || !uuid.test(parsed.generation) || !codeValid(parsed.code) ||
      !Array.isArray(parsed.devices) || parsed.devices.length > 200 ||
      !Array.isArray(parsed.groups) || parsed.groups.length > 100) throw new Error('Invalid chat access record.');
  const devices: StoredChatDevice[] = parsed.devices.map((item: unknown) => {
    if (!record(item) || Object.keys(item).length !== 4 || typeof item.id !== 'string' || !uuid.test(item.id) ||
        !nameValid(item.name, 80) || (item.tokenHash !== null && (typeof item.tokenHash !== 'string' || !hash.test(item.tokenHash))) ||
        (item.remoteId !== null && (typeof item.remoteId !== 'string' || !uuid.test(item.remoteId)))) throw new Error('Invalid chat device.');
    return { id: item.id, name: item.name, tokenHash: item.tokenHash, remoteId: item.remoteId };
  });
  const groups: StoredChatGroup[] = parsed.groups.map((item: unknown) => {
    if (!record(item) || Object.keys(item).length !== 3 || typeof item.id !== 'string' || !uuid.test(item.id) ||
        !nameValid(item.name, 60) || !Array.isArray(item.members) || !item.members.length || item.members.length > 100 ||
        item.members.some((id: unknown) => typeof id !== 'string' || !uuid.test(id))) throw new Error('Invalid chat group.');
    return { id: item.id, name: item.name, members: item.members as string[] };
  });
  const ids = new Set(devices.map((device) => device.id));
  const tokens = devices.map((device) => device.tokenHash).filter((value) => value !== null);
  const links = devices.map((device) => device.remoteId).filter((value) => value !== null);
  if (ids.size !== devices.length || new Set(tokens).size !== tokens.length || new Set(links).size !== links.length ||
      new Set(groups.map((group) => group.id)).size !== groups.length ||
      new Set(groups.map((group) => group.name.toLocaleLowerCase())).size !== groups.length ||
      groups.some((group) => new Set(group.members).size !== group.members.length || group.members.some((id) => !ids.has(id)))) {
    throw new Error('Invalid or duplicate chat access data.');
  }
  return { version: 1, generation: parsed.generation, code: parsed.code, devices, groups };
}
async function read(): Promise<RecordV1 | null> {
  let handle: fs.FileHandle;
  try { handle = await fs.open(recordPath(), 'r'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new Error('Chat access settings could not be opened.', { cause: error });
  }
  try {
    secure();
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > 256 * 1024) throw new Error('Invalid chat access record size.');
    try { return parse(safeStorage.decryptString(await handle.readFile())); }
    catch (error) { throw new Error('Chat access settings cannot be unlocked on this Windows account.', { cause: error }); }
  } finally { await handle.close(); }
}
async function write(value: RecordV1): Promise<void> {
  secure();
  const dir = folder();
  const temporary = path.join(dir, `access-${randomUUID()}.tmp`);
  try {
    await fs.mkdir(dir, { recursive: true });
    const encrypted = safeStorage.encryptString(JSON.stringify(value));
    if (!encrypted.length || encrypted.length > 256 * 1024) throw new Error('Chat access settings are too large.');
    const handle = await fs.open(temporary, 'wx');
    try { await handle.writeFile(encrypted); await handle.sync(); } finally { await handle.close(); }
    const checked = parse(safeStorage.decryptString(await fs.readFile(temporary)));
    if (JSON.stringify(checked) !== JSON.stringify(value)) throw new Error('Chat access verification failed.');
    await fs.rename(temporary, recordPath());
  } catch (error) {
    try { await fs.rm(temporary, { force: true }); }
    catch (cleanupError) { throw new Error('Chat settings and their temporary file could not be saved or cleaned up.', { cause: cleanupError }); }
    throw new Error('Chat access settings could not be saved.', { cause: error });
  }
}
async function required(): Promise<RecordV1> {
  const value = await read();
  if (!value) throw new Error('Set a chat code first.');
  return value;
}

export function chatAccess(): Promise<{ configured: boolean; devices: StoredChatDevice[]; groups: StoredChatGroup[] }> {
  return serialized(async () => {
    const value = await read();
    return { configured: Boolean(value), devices: value?.devices ?? [], groups: value?.groups ?? [] };
  });
}
export function saveChatCode(code: unknown): Promise<void> {
  return serialized(async () => {
    if (!codeValid(code)) throw new Error('Enter a chat code of 4 to 128 characters.');
    const old = await read();
    await write({ version: 1, generation: randomUUID(), code, devices: old?.devices.map((device) => ({ ...device, tokenHash: null, remoteId: null })) ?? [], groups: old?.groups ?? [] });
  });
}
export function verifyChatCode(code: unknown): Promise<string | null> {
  return serialized(async () => {
    const value = await required();
    if (!codeValid(code)) return null;
    const supplied = createHash('sha256').update(code, 'utf8').digest();
    const expected = createHash('sha256').update(value.code, 'utf8').digest();
    return timingSafeEqual(supplied, expected) ? value.generation : null;
  });
}
export function chatCodeMatches(code: unknown): Promise<boolean> {
  return serialized(async () => {
    const value = await read();
    if (!value || !codeValid(code)) return false;
    const supplied = createHash('sha256').update(code, 'utf8').digest();
    const expected = createHash('sha256').update(value.code, 'utf8').digest();
    return timingSafeEqual(supplied, expected);
  });
}
export function chatDevice(tokenHash: string): Promise<StoredChatDevice | null> {
  return serialized(async () => (await read())?.devices.find((device) => device.tokenHash === tokenHash) ?? null);
}
export function approveChatDevice(generation: string, name: string, tokenHash: string): Promise<StoredChatDevice> {
  return serialized(async () => {
    const value = await required();
    if (generation !== value.generation) throw new Error('The chat code changed. Ask the device to connect again.');
    if (!nameValid(name, 80) || !hash.test(tokenHash)) throw new Error('Invalid chat device.');
    if (value.devices.length >= 200) throw new Error('The chat device limit has been reached.');
    if (value.devices.some((device) => device.tokenHash === tokenHash)) throw new Error('This device is already approved.');
    const device = { id: randomUUID(), name: name.trim(), tokenHash, remoteId: null };
    await write({ ...value, devices: [...value.devices, device] });
    return device;
  });
}
export function revokeChatDevice(id: unknown): Promise<void> {
  return serialized(async () => {
    const value = await required();
    if (typeof id !== 'string' || !value.devices.some((device) => device.id === id && device.tokenHash)) throw new Error('Approved chat device not found.');
    await write({ ...value, devices: value.devices.map((device) => device.id === id ? { ...device, tokenHash: null, remoteId: null } : device) });
  });
}
export function removeInactiveChatDevice(id: unknown): Promise<void> {
  return serialized(async () => {
    const value = await required();
    const device = value.devices.find((item) => item.id === id);
    if (!device || device.tokenHash) throw new Error('Select a revoked Chat device.');
    if (value.groups.some((group) => group.members.includes(device.id))) throw new Error('Remove the device from its groups first.');
    await write({ ...value, devices: value.devices.filter((item) => item.id !== id) });
  });
}
export function linkChatDevice(tokenHash: string, remoteId: string): Promise<void> {
  return serialized(async () => {
    const value = await required();
    const device = value.devices.find((item) => item.tokenHash === tokenHash);
    if (!device || !uuid.test(remoteId)) throw new Error('Both Chat and Remote must be approved on this browser.');
    if (value.devices.some((item) => item.id !== device.id && item.remoteId === remoteId)) throw new Error('This Remote device is already linked to another chat device.');
    if (device.remoteId && device.remoteId !== remoteId) throw new Error('This chat device is already linked to a different Remote device.');
    await write({ ...value, devices: value.devices.map((item) => item.id === device.id ? { ...item, remoteId } : item) });
  });
}
export function createChatGroup(name: unknown, memberId: unknown): Promise<StoredChatGroup> {
  return serialized(async () => {
    const value = await required();
    if (!nameValid(name, 60) || typeof memberId !== 'string' || !value.devices.some((device) => device.id === memberId && device.tokenHash)) throw new Error('Enter a group name and select an approved chat device.');
    if (value.groups.length >= 100 || value.groups.some((group) => group.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase())) throw new Error('The group limit was reached or this group name already exists.');
    const group = { id: randomUUID(), name: name.trim(), members: [memberId] };
    await write({ ...value, groups: [...value.groups, group] });
    return group;
  });
}
export function deleteChatGroup(id: unknown): Promise<void> {
  return serialized(async () => {
    const value = await required();
    if (typeof id !== 'string' || !value.groups.some((group) => group.id === id)) throw new Error('Chat group not found.');
    await write({ ...value, groups: value.groups.filter((group) => group.id !== id) });
  });
}
export function changeChatMember(groupId: unknown, memberId: unknown, add: boolean): Promise<void> {
  return serialized(async () => {
    const value = await required();
    const group = value.groups.find((item) => item.id === groupId);
    if (!group || typeof memberId !== 'string') throw new Error('Select a valid group and chat device.');
    const device = value.devices.find((item) => item.id === memberId);
    if (!device) throw new Error('Chat device not found.');
    if (add && (!device.tokenHash || group.members.includes(memberId) || group.members.length >= 100)) throw new Error('The device is inactive, already in the group, or the group is full.');
    if (!add && !group.members.includes(memberId)) throw new Error('This device is not in the group.');
    const members = add ? [...group.members, memberId] : group.members.filter((id) => id !== memberId);
    if (!members.length || (!add && device.tokenHash && !members.some((id) => value.devices.some((item) => item.id === id && item.tokenHash)))) {
      throw new Error('Add another approved chat member before removing the last one.');
    }
    await write({ ...value, groups: value.groups.map((item) => item.id === group.id ? { ...item, members } : item) });
  });
}
