import { app, safeStorage } from 'electron';
import { randomUUID } from 'node:crypto';
import fs = require('node:fs/promises');
import path = require('node:path');

const directory = () => path.join(app.getPath('userData'), 'connection');
const keyPath = () => path.join(directory(), 'branch-key.bin');
let queue: Promise<void> = Promise.resolve();

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

async function readSavedBranchKey(): Promise<string | null> {
  let handle: fs.FileHandle;
  try { handle = await fs.open(keyPath(), 'r'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new Error('The saved branch key could not be opened.');
  }
  try {
    requireSecureStorage();
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size < 1 || stat.size > 64 * 1024) throw new Error('Invalid encrypted key file.');
      const key = safeStorage.decryptString(await handle.readFile());
      if (!validKey(key)) throw new Error('Invalid encrypted key.');
      return key;
    } catch {
      throw new Error('The saved branch key cannot be unlocked on this Windows account. Replace or remove it.');
    }
  } finally { await handle.close(); }
}

function requireSecureStorage(): void {
  if (process.platform !== 'win32' || !safeStorage.isEncryptionAvailable()) {
    throw new Error('Windows secure storage is unavailable.');
  }
}

function validKey(value: unknown): value is string {
  return typeof value === 'string' && /^bph1\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/.test(value);
}

function normalizeWebsiteEndpoint(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048 || value.trim() !== value) {
    throw new Error('Enter the website origin, for example https://church.example.');
  }
  let endpoint: URL;
  try { endpoint = new URL(value); }
  catch { throw new Error('Enter a valid website origin.'); }
  const loopback = endpoint.hostname === 'localhost' || endpoint.hostname === '127.0.0.1' || endpoint.hostname === '[::1]';
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      (endpoint.pathname !== '/' && endpoint.pathname !== '') ||
      (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && loopback && !app.isPackaged))) {
    throw new Error('Use an HTTPS website origin. HTTP is allowed only for a local development server.');
  }
  return endpoint.origin;
}

// Checks both parts before either is saved, so a rejected key never leaves the old key paired with a new address.
export function checkWebsiteConnection(endpoint: unknown, key: string): void {
  normalizeWebsiteEndpoint(endpoint);
  if (key.length === 0) return;
  if (!validKey(key)) throw new Error('Enter a valid branch key issued by the website.');
  requireSecureStorage();
}

export function branchKeyConfigured(): Promise<boolean> {
  return serialized(async () => {
    return (await readSavedBranchKey()) !== null;
  });
}

export function getBranchKey(): Promise<string> {
  return serialized(async () => {
    const key = await readSavedBranchKey();
    if (!key) throw new Error('Save the branch key before syncing with the website.');
    return key;
  });
}

export function websiteEndpoint(): Promise<string | null> {
  return serialized(async () => {
    let raw: string;
    try { raw = await fs.readFile(path.join(directory(), 'website.json'), 'utf8'); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw new Error('The saved website address could not be read.');
    }
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value !== 'object' || value === null || Array.isArray(value) ||
          Object.keys(value).length !== 2 || !('version' in value) || value.version !== 1 ||
          !('endpoint' in value)) throw new Error('Invalid website configuration.');
      return normalizeWebsiteEndpoint(value.endpoint);
    } catch (error) {
      throw new Error('The saved website address is invalid.', { cause: error });
    }
  });
}

export function saveWebsiteEndpoint(value: unknown): Promise<string> {
  return serialized(async () => {
    const endpoint = normalizeWebsiteEndpoint(value);
    const folder = directory();
    const temporary = path.join(folder, `website-${randomUUID()}.tmp`);
    try {
      await fs.mkdir(folder, { recursive: true });
      const handle = await fs.open(temporary, 'wx');
      try { await handle.writeFile(JSON.stringify({ version: 1, endpoint }), 'utf8'); await handle.sync(); }
      finally { await handle.close(); }
      await fs.rename(temporary, path.join(folder, 'website.json'));
      return endpoint;
    } catch (error) {
      try { await fs.rm(temporary, { force: true }); }
      catch { throw new Error('Could not save the website address or remove its temporary file.'); }
      throw new Error('Could not save the website address.', { cause: error });
    }
  });
}

export function saveBranchKey(value: unknown): Promise<boolean> {
  return serialized(async () => {
    if (!validKey(value)) throw new Error('Enter a valid branch key issued by the website.');
    requireSecureStorage();
    const temporary = path.join(directory(), `branch-key-${randomUUID()}.tmp`);
    try {
      await fs.mkdir(directory(), { recursive: true });
      const encrypted = safeStorage.encryptString(value);
      if (!encrypted.length || encrypted.length > 64 * 1024) throw new Error('Invalid encrypted key.');
      const handle = await fs.open(temporary, 'wx');
      try { await handle.writeFile(encrypted); await handle.sync(); } finally { await handle.close(); }
      if (safeStorage.decryptString(await fs.readFile(temporary)) !== value) throw new Error('Could not verify encrypted key.');
      await fs.rename(temporary, keyPath());
      return true;
    } catch {
      try { await fs.rm(temporary, { force: true }); }
      catch { throw new Error('Could not save the key or remove its encrypted temporary file. The previous key was not intentionally removed.'); }
      throw new Error('Could not securely save the branch key. The previous key was not intentionally removed.');
    }
  });
}

export function removeBranchKey(): Promise<boolean> {
  return serialized(async () => {
    try { await fs.rm(keyPath(), { force: true }); }
    catch { throw new Error('Could not remove the saved branch key.'); }
    return false;
  });
}
