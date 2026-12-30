import { app, safeStorage } from 'electron';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { RemoteDevice, RemoteRole } from '../shared/display';
import fs = require('node:fs/promises');
import path = require('node:path');

interface RemoteAccessRecord {
  version: 2;
  generation: string;
  code: string;
  devices: (RemoteDevice & { tokenHash: string })[];
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hash = /^[a-f0-9]{64}$/;
const directory = () => path.join(app.getPath('userData'), 'remote-access');
const recordPath = () => path.join(directory(), 'access.bin');
let queue: Promise<void> = Promise.resolve();

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

function requireSecureStorage(): void {
  if (process.platform !== 'win32' || !safeStorage.isEncryptionAvailable()) {
    throw new Error('Windows secure storage is unavailable. The remote code cannot be saved.');
  }
}

function validCode(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 4 && value.length <= 128 && value.trim().length > 0;
}

function parseRecord(value: string): RemoteAccessRecord {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
      !('version' in parsed) || (parsed.version !== 1 && parsed.version !== 2) ||
      !('generation' in parsed) || typeof parsed.generation !== 'string' ||
      !uuid.test(parsed.generation) ||
      !('code' in parsed) || !validCode(parsed.code)) {
    throw new Error('Invalid remote access record.');
  }
  if (parsed.version === 1 && Object.keys(parsed).length === 3) {
    return { version: 2, generation: parsed.generation, code: parsed.code, devices: [] };
  }
  if (parsed.version !== 2 || Object.keys(parsed).length !== 4 || !('devices' in parsed) ||
      !Array.isArray(parsed.devices) || parsed.devices.length > 100) throw new Error('Invalid remote access record.');
  const devices: RemoteAccessRecord['devices'] = parsed.devices.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).length !== 4 ||
        !('id' in item) || typeof item.id !== 'string' || !uuid.test(item.id) ||
        !('name' in item) || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 80 ||
        !('role' in item) || (item.role !== 'control' && item.role !== 'view') ||
        !('tokenHash' in item) || typeof item.tokenHash !== 'string' || !hash.test(item.tokenHash)) {
      throw new Error('Invalid remote device.');
    }
    return { id: item.id, name: item.name, role: item.role, tokenHash: item.tokenHash };
  });
  if (new Set(devices.map((item) => item.id)).size !== devices.length ||
      new Set(devices.map((item) => item.tokenHash)).size !== devices.length) throw new Error('Duplicate remote device.');
  return { version: 2, generation: parsed.generation, code: parsed.code, devices };
}

async function readRecord(): Promise<RemoteAccessRecord | null> {
  let handle: fs.FileHandle;
  try { handle = await fs.open(recordPath(), 'r'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new Error('The saved remote access code could not be opened.', { cause: error });
  }
  try {
    requireSecureStorage();
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > 64 * 1024) throw new Error('Invalid encrypted remote access record.');
    try { return parseRecord(safeStorage.decryptString(await handle.readFile())); }
    catch (error) { throw new Error('The saved remote access code cannot be unlocked on this Windows account.', { cause: error }); }
  } finally { await handle.close(); }
}

export function remoteCodeConfigured(): Promise<boolean> {
  return serialized(async () => (await readRecord()) !== null);
}

async function writeRecord(record: RemoteAccessRecord): Promise<void> {
    const folder = directory();
    const temporary = path.join(folder, `access-${randomUUID()}.tmp`);
    try {
      await fs.mkdir(folder, { recursive: true });
      const encrypted = safeStorage.encryptString(JSON.stringify(record));
      if (!encrypted.length || encrypted.length > 64 * 1024) throw new Error('Invalid encrypted remote access record.');
      const handle = await fs.open(temporary, 'wx');
      try { await handle.writeFile(encrypted); await handle.sync(); }
      finally { await handle.close(); }
      const verified = parseRecord(safeStorage.decryptString(await fs.readFile(temporary)));
      if (JSON.stringify(verified) !== JSON.stringify(record)) throw new Error('Remote access record verification failed.');
      await fs.rename(temporary, recordPath());
    } catch (error) {
      try { await fs.rm(temporary, { force: true }); }
      catch (cleanupError) {
        throw new Error('Remote access settings could not be saved or their temporary file removed.', { cause: cleanupError });
      }
      throw new Error('Remote access settings could not be saved. The previous settings were not intentionally removed.', { cause: error });
    }
}

export function saveRemoteCode(value: unknown): Promise<boolean> {
  return serialized(async () => {
    if (!validCode(value)) throw new Error('Enter a remote code of 4 to 128 characters.');
    requireSecureStorage();
    await readRecord();
    await writeRecord({ version: 2, generation: randomUUID(), code: value, devices: [] });
    return true;
  });
}

export function verifyRemoteCode(value: unknown): Promise<string | null> {
  return serialized(async () => {
    const record = await readRecord();
    if (!record) throw new Error('Set a remote code before starting the service.');
    if (!validCode(value)) return null;
    const supplied = createHash('sha256').update(value, 'utf8').digest();
    const expected = createHash('sha256').update(record.code, 'utf8').digest();
    return timingSafeEqual(supplied, expected) ? record.generation : null;
  });
}

export function remoteGeneration(): Promise<string> {
  return serialized(async () => {
    const record = await readRecord();
    if (!record) throw new Error('Set a remote code before starting the service.');
    return record.generation;
  });
}

export function remoteDevices(): Promise<RemoteDevice[]> {
  return serialized(async () => (await readRecord())?.devices.map(({ id, name, role }) => ({ id, name, role })) ?? []);
}

export function remoteDeviceRole(tokenHash: string): Promise<RemoteRole | null> {
  return serialized(async () => {
    const record = await readRecord();
    return record?.devices.find((device) => device.tokenHash === tokenHash)?.role ?? null;
  });
}

export function remoteDeviceForToken(tokenHash: string): Promise<RemoteDevice | null> {
  return serialized(async () => {
    const device = (await readRecord())?.devices.find((item) => item.tokenHash === tokenHash);
    return device ? { id: device.id, name: device.name, role: device.role } : null;
  });
}

export function approveRemoteDevice(generation: string, device: RemoteDevice, tokenHash: string): Promise<void> {
  return serialized(async () => {
    const record = await readRecord();
    if (!record || record.generation !== generation) throw new Error('The access code changed. Ask the device to connect again.');
    if (!uuid.test(device.id) || !device.name.trim() || device.name.length > 80 ||
        (device.role !== 'view' && device.role !== 'control') || !hash.test(tokenHash)) throw new Error('Invalid remote device.');
    if (record.devices.length >= 100) throw new Error('The device limit has been reached. Revoke a device first.');
    if (record.devices.some((item) => item.id === device.id || item.tokenHash === tokenHash)) throw new Error('This device is already approved.');
    await writeRecord({ ...record, devices: [...record.devices, { ...device, tokenHash }] });
  });
}

export function revokeRemoteDevice(id: unknown): Promise<void> {
  return serialized(async () => {
    if (typeof id !== 'string' || !uuid.test(id)) throw new Error('Invalid remote device.');
    const record = await readRecord();
    if (!record || !record.devices.some((device) => device.id === id)) throw new Error('The device was not found.');
    await writeRecord({ ...record, devices: record.devices.filter((device) => device.id !== id) });
  });
}
