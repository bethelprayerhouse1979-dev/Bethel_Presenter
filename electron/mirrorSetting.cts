import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import fs = require('node:fs/promises');
import path = require('node:path');
import { renameWithRetry } from './atomicRename.cjs';

const file = () => path.join(app.getPath('userData'), 'mirror.json');
let enabled = false;
let queue: Promise<void> = Promise.resolve();

// Off unless a valid saved choice says otherwise, so an unreadable file never starts screen captures.
export async function initializeMirrorSetting(): Promise<void> {
  try {
    const value: unknown = JSON.parse(await fs.readFile(file(), 'utf8'));
    enabled = typeof value === 'object' && value !== null && 'version' in value && value.version === 1 &&
      'enabled' in value && value.enabled === true;
  } catch (error) {
    enabled = false;
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('The Projector Mirror setting could not be read; Mirror is off.');
  }
}

export function mirrorEnabled(): boolean { return enabled; }

export function saveMirrorEnabled(value: unknown): Promise<void> {
  const result = queue.then(async () => {
    if (typeof value !== 'boolean') throw new Error('Invalid Projector Mirror setting.');
    // Turning off takes effect even if the choice cannot be saved.
    if (!value) enabled = false;
    const temporary = `${file()}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify({ version: 1, enabled: value }), 'utf8');
      await renameWithRetry(temporary, file());
    } catch (error) {
      await fs.rm(temporary, { force: true }).catch(() => undefined);
      throw new Error(value ? 'Could not save the Projector Mirror setting. Mirror was not turned on.'
        : 'Projector Mirror is off for now, but the choice could not be saved for next time.', { cause: error });
    }
    enabled = value;
  });
  queue = result.catch(() => undefined);
  return result;
}
