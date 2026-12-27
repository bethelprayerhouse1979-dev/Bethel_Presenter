import { app, BrowserWindow, dialog } from 'electron';
import { randomUUID } from 'node:crypto';
import fs = require('node:fs/promises');
import path = require('node:path');
import { TextDecoder } from 'node:util';
import { parseScheduleFile, resolveSchedule, scheduleFromLibrary } from '../shared/scheduleFile';
import type { ScheduleFile, SchedulePreview } from '../shared/scheduleFile';
import type { SongLibrary } from '../shared/songs';
import { songContent } from '../shared/songs';
import { renameWithRetry } from './atomicRename.cjs';
import { getSongs, updateSongs } from './songs.cjs';

const maxBytes = 16 * 1024 * 1024;
let staged: { token: string; generation: number; file: ScheduleFile } | null = null;

function protectedPath(file: string): boolean {
  const relative = path.relative(app.getPath('userData').toLowerCase(), path.resolve(file).toLowerCase());
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

async function fileStats(file: string): Promise<Awaited<ReturnType<typeof fs.lstat>> | null> {
  try { return await fs.lstat(file); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

export async function saveScheduleFile(window: BrowserWindow): Promise<string | null> {
  const current = await getSongs();
  const data = JSON.stringify(scheduleFromLibrary(current), null, 2) + '\n';
  if (Buffer.byteLength(data, 'utf8') > maxBytes) throw new Error('The schedule exceeds the 16 MB file limit.');
  const choice = await dialog.showSaveDialog(window, { title: 'Save schedule', defaultPath: 'Schedule.bethel-schedule.json',
    filters: [{ name: 'Bethel schedule', extensions: ['json'] }] });
  if (choice.canceled) return null;
  const file = choice.filePath;
  if (!file || protectedPath(file)) throw new Error('Choose a file outside Presenter app data.');
  const existing = await fileStats(file);
  if (existing && (!existing.isFile() || existing.isSymbolicLink())) throw new Error('Choose a regular file, not a folder or link.');
  if (existing) {
    const confirmation = await dialog.showMessageBox(window, { type: 'warning', buttons: ['Cancel', 'Overwrite'], defaultId: 0, cancelId: 0,
      message: `Overwrite ${path.basename(file)}?`, detail: 'The existing file will be replaced.' });
    if (confirmation.response !== 1) return null;
  }
  if ((await getSongs()).generation !== current.generation) throw new Error('The song library changed while saving. Review the schedule and save again.');
  if (!existing) {
    let handle: fs.FileHandle;
    try { handle = await fs.open(file, 'wx'); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('The file appeared while saving. Choose it again to confirm overwriting.');
      throw error;
    }
    try { await handle.writeFile(data, 'utf8'); await handle.sync(); }
    catch (error) { throw new Error('Saving failed; an incomplete file may remain at the selected location.', { cause: error }); }
    finally { await handle.close(); }
  } else {
    const temporary = `${file}.${randomUUID()}.tmp`;
    let created = false;
    try {
      const handle = await fs.open(temporary, 'wx');
      created = true;
      try { await handle.writeFile(data, 'utf8'); await handle.sync(); } finally { await handle.close(); }
      const latest = await fileStats(file);
      if (!latest || !latest.isFile() || latest.isSymbolicLink() || latest.ino !== existing.ino ||
          latest.size !== existing.size || latest.mtimeMs !== existing.mtimeMs) {
        throw new Error('The selected file changed. Review it and save again.');
      }
      await renameWithRetry(temporary, file);
    } finally { if (created) await fs.rm(temporary, { force: true }); }
  }
  if ((await fs.readFile(file, 'utf8')) !== data) throw new Error('The saved schedule could not be verified. Inspect the selected file before using it.');
  return file;
}

export async function openScheduleFile(window: BrowserWindow): Promise<SchedulePreview | null> {
  staged = null;
  const choice = await dialog.showOpenDialog(window, { title: 'Open schedule', properties: ['openFile'],
    filters: [{ name: 'Bethel schedule', extensions: ['json'] }] });
  if (choice.canceled) return null;
  const file = choice.filePaths[0];
  if (!file) throw new Error('Choose a schedule file.');
  const handle = await fs.open(file, 'r');
  let bytes: Buffer;
  try {
    const stats = await handle.stat();
    if (!stats.isFile() || stats.size === 0 || stats.size > maxBytes) throw new Error('Choose a non-empty schedule file no larger than 16 MB.');
    const buffer = Buffer.alloc(maxBytes + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, null);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > maxBytes) throw new Error('The schedule file is too large.');
    bytes = buffer.subarray(0, length);
  } finally { await handle.close(); }
  let value: unknown;
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown; }
  catch { throw new Error('The schedule is not valid UTF-8 JSON.'); }
  const parsed = parseScheduleFile(value);
  const current = await getSongs();
  const items = resolveSchedule(parsed, current);
  const token = randomUUID();
  staged = { token, generation: current.generation, file: parsed };
  return { token, source: path.basename(file), songs: items.map(({ song, reference }) => ({
    title: song ? songContent(song).title : reference.title,
    status: !song ? 'missing' : song.hidden ? 'hidden' : 'available',
  })) };
}

export async function applyScheduleFile(token: unknown): Promise<SongLibrary> {
  if (typeof token !== 'string' || !staged || token !== staged.token) throw new Error('The schedule preview expired. Open the file again.');
  const chosen = staged;
  const current = await getSongs();
  if (current.generation !== chosen.generation) throw new Error('The song library changed. Open the schedule again.');
  const items = resolveSchedule(chosen.file, current);
  if (items.some(({ song }) => !song || song.hidden)) throw new Error('Resolve missing or hidden songs before opening this schedule.');
  current.schedule = items.map(({ song }) => {
    if (!song) throw new Error('A scheduled song is missing.');
    return song.id;
  });
  const result = await updateSongs(current, chosen.generation);
  staged = null;
  return result;
}
