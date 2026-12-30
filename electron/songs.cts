import { app, BrowserWindow, dialog } from 'electron';
import { randomUUID } from 'node:crypto';
import fs = require('node:fs/promises');
import path = require('node:path');
import { TextDecoder } from 'node:util';
import { renameWithRetry } from './atomicRename.cjs';
import { mergeWebsiteSnapshot, parseWebsiteSnapshot } from '../shared/songTransfer';
import type { WebsiteEntry, WebsiteSnapshot } from '../shared/songTransfer';
import { parseWebsiteSnapshotV2 } from '../shared/songTransferV2';
import type { WebsiteSnapshotV2Contract } from '../shared/songTransferV2';
import { parseSongLibrary, songContent } from '../shared/songs';
import type { SongHistoryItem, SongLibrary, SongOperationResult, SongRecord, SongStage } from '../shared/songs';

const maxBytes = 64 * 1024 * 1024;
const maxSnapshotBytes = 256 * 1024 * 1024;
const directory = () => path.join(app.getPath('userData'), 'songs');
const libraryPath = () => path.join(directory(), 'library.json');
const historyDir = () => path.join(directory(), 'history');
const indexPath = () => path.join(historyDir(), 'index.json');
const journalPath = () => path.join(directory(), 'operation.json');
type HistoryIndex = { version: 1; imports: string[]; backups: string[] };
type Additions = { imports: string | null; backups: string | null };
type Journal = { version: 1; phase: 'prepared' | 'committed'; previous: SongLibrary; targetGeneration: number; oldIndex: HistoryIndex; additions: Additions };
type Backup = { format: 'bethel-presenter-song-backup'; version: 1 | 3; intent: 'presenter-song-backup'; createdAt: string; library: SongLibrary };
type Staged = { info: SongStage; generation: number; source: string; value: WebsiteSnapshot | Backup; raw: string };
let library: SongLibrary | null = null;
let staged: Staged | null = null;
let queue: Promise<void> = Promise.resolve();
let operationEpoch = 0;
let pendingOperations = 0;

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

// Counts as a possible library change, so a remote send in progress is refused. Reads use enqueue().
function serialized<T>(task: () => Promise<T>): Promise<T> {
  operationEpoch += 1;
  pendingOperations += 1;
  const result = enqueue(task);
  const settled = result.then((value) => { pendingOperations -= 1; return value; }, (error: unknown) => { pendingOperations -= 1; throw error; });
  return settled;
}

export function songOperationState(): { epoch: number; pending: number } {
  return { epoch: operationEpoch, pending: pendingOperations };
}

function empty(): SongLibrary { return { version: 1, generation: 0, songs: [], schedule: [] }; }
function state(): SongLibrary {
  if (!library) throw new Error('Song library has not been loaded.');
  return structuredClone(library);
}

async function atomicWrite(file: string, data: string): Promise<void> {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await fs.open(temporary, 'wx');
    try { await handle.writeFile(data, 'utf8'); await handle.sync(); } finally { await handle.close(); }
    await renameWithRetry(temporary, file);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

async function writeExport(file: string, data: string): Promise<void> {
  let handle: fs.FileHandle;
  try { handle = await fs.open(file, 'wx'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('That file already exists. Choose a new filename; existing files are never overwritten.');
    throw error;
  }
  try {
    await handle.writeFile(data, 'utf8');
    await handle.sync();
  } catch (error) {
    throw new Error('Export failed; an incomplete file may remain at the selected destination.', { cause: error });
  } finally { await handle.close(); }
  if ((await readUtf8(file)) !== data) throw new Error('The exported file could not be verified; inspect it before use.');
}

async function readUtf8(file: string): Promise<string> {
  const handle = await fs.open(file, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > maxSnapshotBytes || stat.size === 0) throw new Error('Choose a non-empty JSON file no larger than 256 MiB.');
    const bytes = await handle.readFile();
    if (bytes.length > maxSnapshotBytes) throw new Error('The selected file exceeds 256 MiB.');
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } finally { await handle.close(); }
}

async function ensureImportDiskSpace(dataBytes: number): Promise<void> {
  const stat = await fs.statfs(directory());
  const available = Number(stat.bavail) * Number(stat.bsize);
  if (!Number.isSafeInteger(available) || available < dataBytes * 2) {
    throw new Error('There is not enough free disk space to stage and back up this song snapshot safely. No songs were changed.');
  }
}

function parseJson(data: string): unknown {
  try { return JSON.parse(data) as unknown; } catch { throw new Error('The file is not valid JSON.'); }
}

function parseBackup(value: unknown): Backup {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid song backup.');
  const item = value as Record<string, unknown>;
  if (item.format === 'bethel-presenter-song-backup' && typeof item.version === 'number' &&
      Number.isSafeInteger(item.version) && item.version !== 1 && item.version !== 3) {
    throw new Error(`Song backup version ${item.version} is not supported by this Presenter. Use a compatible Presenter version.`);
  }
  const keys = ['format', 'version', 'intent', 'createdAt', 'library'];
  if (Object.keys(item).some((key) => !keys.includes(key)) || keys.some((key) => !(key in item)) ||
      item.format !== 'bethel-presenter-song-backup' || (item.version !== 1 && item.version !== 3) || item.intent !== 'presenter-song-backup' ||
      typeof item.createdAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(item.createdAt) ||
      !Number.isFinite(Date.parse(item.createdAt)) || new Date(item.createdAt).toISOString() !== item.createdAt) {
    throw new Error('Unsupported or invalid song backup.');
  }
  const checked = parseSongLibrary(item.library);
  if (checked.version !== item.version) throw new Error('Song backup and library versions do not match.');
  return { format: 'bethel-presenter-song-backup', version: checked.version, intent: 'presenter-song-backup',
    createdAt: item.createdAt, library: checked };
}

function backup(current: SongLibrary): Backup {
  return { format: 'bethel-presenter-song-backup', version: current.version, intent: 'presenter-song-backup',
    createdAt: new Date().toISOString(), library: current };
}

async function load(): Promise<void> {
  if (library) return;
  await fs.mkdir(historyDir(), { recursive: true });
  try { library = parseSongLibrary(parseJson(await readUtf8(libraryPath()))); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Could not load the song library; no data was replaced. ${detail}`, { cause: error });
    }
    library = empty();
  }
  try { await recoverInterruptedOperation(); }
  catch (error) {
    library = null;
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not recover an interrupted song operation. The library was not opened. ${detail}`, { cause: error });
  }
}

async function save(next: SongLibrary): Promise<SongLibrary> {
  const checked = parseSongLibrary(next);
  const data = JSON.stringify(checked);
  if (Buffer.byteLength(data, 'utf8') > maxBytes) throw new Error('The song library exceeds the 64 MB limit.');
  await atomicWrite(libraryPath(), data);
  library = checked;
  staged = null;
  return state();
}

function withinHistory(file: string): boolean {
  const relative = path.relative(historyDir().toLowerCase(), path.resolve(file).toLowerCase());
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

function withinUserData(file: string): boolean {
  const relative = path.relative(app.getPath('userData').toLowerCase(), path.resolve(file).toLowerCase());
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

function validHistoryName(name: unknown, type: 'import' | 'backup'): name is string {
  return typeof name === 'string' && new RegExp(`^${type}-[0-9a-f-]{36}\\.json$`).test(name);
}

function parseIndex(raw: unknown): HistoryIndex {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid history index.');
  const index = raw as Record<string, unknown>;
  if (Object.keys(index).sort().join(',') !== 'backups,imports,version' || index.version !== 1 ||
      !Array.isArray(index.imports) || !Array.isArray(index.backups) ||
      !index.imports.every((name: unknown) => validHistoryName(name, 'import')) ||
      !index.backups.every((name: unknown) => validHistoryName(name, 'backup')) ||
      new Set(index.imports).size !== index.imports.length || new Set(index.backups).size !== index.backups.length) {
    throw new Error('Invalid history index.');
  }
  return { version: 1, imports: index.imports, backups: index.backups };
}

async function readIndex(): Promise<HistoryIndex> {
  try {
    return parseIndex(parseJson(await readUtf8(indexPath())));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { version: 1, imports: [], backups: [] };
    throw error;
  }
}

function historyPlan(index: HistoryIndex, additions: Additions): { retained: HistoryIndex; obsolete: string[] } {
  const imports = additions.imports ? [additions.imports, ...index.imports] : index.imports;
  const backups = additions.backups ? [additions.backups, ...index.backups] : index.backups;
  return { retained: { version: 1, imports: imports.slice(0, 3), backups: backups.slice(0, 3) },
    obsolete: [...imports.slice(3), ...backups.slice(3)] };
}

async function pruneHistory(names: string[]): Promise<string> {
  const failures: string[] = [];
  for (const name of names) {
    try { await fs.rm(path.join(historyDir(), name), { force: true }); }
    catch (error) { failures.push(`${name}: ${String(error)}`); }
  }
  return failures.length ? ` Some old app-managed history could not be removed: ${failures.join('; ')}` : '';
}

function parseJournal(raw: unknown): Journal {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid song operation journal.');
  const item = raw as Record<string, unknown>;
  if (typeof item.version === 'number' && Number.isSafeInteger(item.version) && item.version > 1) {
    throw new Error(`Song operation journal version ${item.version} is not supported by this Presenter. Use a compatible Presenter version.`);
  }
  if (Object.keys(item).sort().join(',') !== 'additions,oldIndex,phase,previous,targetGeneration,version' ||
      item.version !== 1 || (item.phase !== 'prepared' && item.phase !== 'committed') ||
      typeof item.targetGeneration !== 'number' || !Number.isSafeInteger(item.targetGeneration) ||
      !item.additions || typeof item.additions !== 'object' || Array.isArray(item.additions)) throw new Error('Invalid song operation journal.');
  const additions = item.additions as Record<string, unknown>;
  if (Object.keys(additions).sort().join(',') !== 'backups,imports' ||
      (additions.imports !== null && !validHistoryName(additions.imports, 'import')) ||
      (additions.backups !== null && !validHistoryName(additions.backups, 'backup'))) throw new Error('Invalid song operation history.');
  const previous = parseSongLibrary(item.previous);
  if (item.targetGeneration !== previous.generation + 1) throw new Error('Invalid song operation generation.');
  return { version: 1, phase: item.phase, previous, targetGeneration: item.targetGeneration, oldIndex: parseIndex(item.oldIndex),
    additions: { imports: additions.imports as string | null, backups: additions.backups as string | null } };
}

async function recoverInterruptedOperation(): Promise<void> {
  let journal: Journal;
  try { journal = parseJournal(parseJson(await readUtf8(journalPath()))); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  const plan = historyPlan(journal.oldIndex, journal.additions);
  if (journal.phase === 'prepared') {
    const current = state();
    if ((current.generation !== journal.previous.generation && current.generation !== journal.targetGeneration) ||
        (current.generation === journal.previous.generation &&
          JSON.stringify(current) !== JSON.stringify(journal.previous))) {
      throw new Error('Prepared song operation does not match the current library; no data was replaced.');
    }
    await save(journal.previous);
    await atomicWrite(indexPath(), JSON.stringify(journal.oldIndex));
  } else {
    if (state().generation !== journal.targetGeneration) throw new Error('Committed song operation has an unexpected library generation.');
    await atomicWrite(indexPath(), JSON.stringify(plan.retained));
    const warning = await pruneHistory(plan.obsolete);
    if (warning) throw new Error(warning);
  }
  await fs.rm(journalPath());
}

async function commitWithHistory(current: SongLibrary, next: SongLibrary, index: HistoryIndex, additions: Additions): Promise<{ library: SongLibrary; warning: string }> {
  const journal: Journal = { version: 1, phase: 'prepared', previous: current, targetGeneration: next.generation, oldIndex: index, additions };
  const journalData = JSON.stringify(journal);
  if (Buffer.byteLength(journalData, 'utf8') > maxBytes) throw new Error('The operation journal exceeds the 64 MB limit.');
  const plan = historyPlan(index, additions);
  await atomicWrite(journalPath(), journalData);
  let result: SongLibrary;
  try {
    result = await save(next);
    await atomicWrite(indexPath(), JSON.stringify(plan.retained));
    await atomicWrite(journalPath(), JSON.stringify({ ...journal, phase: 'committed' }));
  } catch (error) {
    try {
      await save(current);
      await atomicWrite(indexPath(), JSON.stringify(index));
      await fs.rm(journalPath(), { force: true });
    } catch (rollback) {
      library = null;
      throw new Error(`Song operation failed and automatic rollback needs attention: ${String(rollback)}`, { cause: error });
    }
    throw new Error('Song operation failed; the prior library was restored and history was not pruned.', { cause: error });
  }
  const warning = await pruneHistory(plan.obsolete);
  try { await fs.rm(journalPath()); }
  catch (error) {
    library = null;
    return { library: result, warning: `${warning} The completed operation journal could not be removed: ${String(error)}` };
  }
  return { library: result, warning };
}

async function createHistory(type: 'import' | 'backup', data: string): Promise<string> {
  const name = `${type}-${randomUUID()}.json`;
  const destination = path.join(historyDir(), name);
  await atomicWrite(destination, data);
  const stat = await fs.stat(destination);
  if (!stat.isFile() || stat.size > 256 * 1024 * 1024) throw new Error('The app-managed history copy exceeds the supported snapshot size.');
  const handle = await fs.open(destination, 'r');
  let read: string;
  try {
    const bytes = await handle.readFile();
    read = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } finally { await handle.close(); }
  if (read !== data) throw new Error('Could not verify the app-managed history copy.');
  if (type === 'backup') parseBackup(parseJson(read));
  else {
    const parsed = parseJson(read);
    if (parsed && typeof parsed === 'object' && 'version' in parsed && (parsed as Record<string, unknown>).version === 2) {
      parseWebsiteSnapshotV2(read);
    } else parseWebsiteSnapshot(parsed);
  }
  return name;
}

async function finishHistory(index: HistoryIndex, additions: { imports?: string; backups?: string }): Promise<string> {
  const plan = historyPlan(index, { imports: additions.imports ?? null, backups: additions.backups ?? null });
  await atomicWrite(indexPath(), JSON.stringify(plan.retained));
  return pruneHistory(plan.obsolete);
}

function invalidate(song: SongRecord): void {
  song.acknowledged = false;
  song.reviewed = false;
  song.issues = song.issues.map((issue) => ({ ...issue, stale: true, checked: false }));
}

function convertWebsiteSnapshotV2(snapshotV2: WebsiteSnapshotV2Contract): WebsiteSnapshot {
  return {
    format: 'bethel-presenter-songs', version: 1, intent: 'website-full-snapshot',
    libraryId: snapshotV2.libraryId, snapshotId: snapshotV2.snapshotId,
    exportedAt: snapshotV2.snapshotAt, songCount: snapshotV2.songCount,
    songs: snapshotV2.songs.map((song) => ({
      id: song.id, version: song.version, revision: song.revision, title: song.title,
      titleTamil: song.titleTamil, author: song.author, copyright: song.copyright,
      publicationStatus: song.publicationStatus, sourceStatus: song.sourceStatus,
      reviewStatus: song.reviewStatus, warnings: song.warnings,
      sections: song.sections,
    })),
  };
}

function applySnapshot(current: SongLibrary, snapshot: WebsiteSnapshot, replace: boolean): { library: SongLibrary; summary: string } {
  if (replace && snapshot.songs.length === 0) throw new Error('An empty snapshot cannot replace the library. Use reset instead.');
  const original = replace ? [] : current.songs;
  const web: WebsiteEntry[] = original.filter((song) => song.website).map((song) => ({
    libraryId: song.website!.libraryId, base: song.website!.base, incoming: song.website!.incoming,
    localOverride: song.local ? { title: song.local.title, slides: song.local.slides } : null, hidden: song.hidden,
  }));
  const merged = mergeWebsiteSnapshot(web, snapshot);
  const localTitles = new Set(original.filter((song) => song.origin === 'local').map((song) => songContent(song).title.normalize('NFC').trim().toLowerCase()));
  const possibleDuplicates = snapshot.songs.filter((song) => localTitles.has(song.title.normalize('NFC').trim().toLowerCase())).map((song) => song.title);
  const songs = structuredClone(original);
  const songByWebsiteId = new Map(songs.filter((item) => item.website).map((item) =>
    [JSON.stringify([item.website!.libraryId, item.website!.base.id]), item]));
  for (const entry of merged.entries) {
    const key = JSON.stringify([entry.libraryId, entry.base.id]);
    let song = songByWebsiteId.get(key);
    if (!song) {
      song = { id: randomUUID(), origin: 'website', local: null, website: { libraryId: entry.libraryId, base: entry.base, incoming: entry.incoming },
        hidden: false, acknowledged: false, reviewed: false, issues: [] };
      songs.push(song);
      songByWebsiteId.set(key, song);
    } else if (song.website) {
      if (JSON.stringify(song.website.base) !== JSON.stringify(entry.base) || JSON.stringify(song.website.incoming) !== JSON.stringify(entry.incoming)) invalidate(song);
      song.website.base = entry.base;
      song.website.incoming = entry.incoming;
    }
  }
  return { library: { ...current, generation: current.generation + 1, songs, schedule: replace ? [] : current.schedule },
    summary: `${merged.added} added, ${merged.updated} updated, ${merged.conflicts} conflicts, ${merged.skipped.length} older or inconsistent skipped${merged.skipped.length ? ` (${merged.skipped.map((item) => `${item.id}: ${item.reason}`).join('; ')})` : ''}.${possibleDuplicates.length ? ` Possible same-title local duplicates (kept separately): ${possibleDuplicates.slice(0, 20).join('; ')}${possibleDuplicates.length > 20 ? ` and ${possibleDuplicates.length - 20} more` : ''}.` : ''}` };
}

export function getSongs(): Promise<SongLibrary> {
  return enqueue(async () => { await load(); return state(); });
}

export function updateSongs(value: unknown, generation: unknown): Promise<SongLibrary> {
  return serialized(async () => {
    await load();
    const current = state();
    if (generation !== current.generation) throw new Error('Songs changed elsewhere. Reload before saving.');
    const next = parseSongLibrary(value);
    if (next.generation !== current.generation) throw new Error('Invalid song library generation.');
    if (current.version === 3 && next.version !== 3) throw new Error('Cannot discard saved schedules through an older library format.');
    next.generation++;
    return save(next);
  });
}

// File dialogs stay outside the queue: phones and Go Live also wait for it.
export async function stageSongs(window: BrowserWindow, intent: unknown): Promise<SongStage | null> {
  await serialized(async () => {
    await load();
    if (intent !== 'merge' && intent !== 'replace' && intent !== 'restore') throw new Error('Invalid song operation.');
    staged = null;
  });
  if (intent !== 'merge' && intent !== 'replace' && intent !== 'restore') throw new Error('Invalid song operation.');
  const choice = await dialog.showOpenDialog(window, { title: intent === 'restore' ? 'Choose song backup' : 'Choose website song snapshot',
    properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (choice.canceled) return null;
  const file = choice.filePaths[0];
  if (!file || withinHistory(file)) throw new Error('Choose a file outside the app-managed song history.');
  return serialized(async () => {
    await load();
    const raw = await readUtf8(file);
    const parsed = parseJson(raw);
    const isV2 = intent !== 'restore' && parsed && typeof parsed === 'object' &&
      (parsed as Record<string, unknown>).version === 2;
    let value: WebsiteSnapshot | Backup;
    if (intent === 'restore') value = parseBackup(parsed);
    else if (isV2) {
      await ensureImportDiskSpace(Buffer.byteLength(raw, 'utf8'));
      const snapshotV2 = parseWebsiteSnapshotV2(raw);
      value = convertWebsiteSnapshotV2(snapshotV2);
    } else value = parseWebsiteSnapshot(parsed);
    const current = state();
    const plan = intent === 'restore' ? null : applySnapshot(current, value as WebsiteSnapshot, intent === 'replace');
    const info: SongStage = { token: randomUUID(), intent, source: path.basename(file),
      date: 'createdAt' in value ? value.createdAt : value.exportedAt,
      count: 'library' in value ? value.library.songs.length : value.songs.length,
      summary: plan ? plan.summary : 'Restore replaces all Presenter songs, review data, hidden songs, the current schedule and saved schedules.' };
    staged = { info, generation: current.generation, source: file, value, raw };
    return structuredClone(info);
  });
}

export function stageDownloadedWebsiteSnapshot(raw: string): Promise<SongStage> {
  return serialized(async () => {
    await load();
    staged = null;
    if (Buffer.byteLength(raw, 'utf8') > maxBytes) throw new Error('The website snapshot exceeds the 64 MiB limit.');
    const value = parseWebsiteSnapshot(parseJson(raw));
    const current = state();
    const plan = applySnapshot(current, value, false);
    const info: SongStage = {
      token: randomUUID(), intent: 'merge', source: 'Authenticated website download',
      date: value.exportedAt, count: value.songCount, summary: plan.summary,
    };
    staged = { info, generation: current.generation, source: 'authenticated-website', value, raw };
    return structuredClone(info);
  });
}

export function stageDownloadedWebsiteSnapshotV2(raw: string): Promise<SongStage> {
  return serialized(async () => {
    await load();
    staged = null;
    const dataBytes = Buffer.byteLength(raw, 'utf8');
    await ensureImportDiskSpace(dataBytes);
    const snapshotV2 = parseWebsiteSnapshotV2(raw);
    const snapshot = convertWebsiteSnapshotV2(snapshotV2);
    const current = state();
    const plan = applySnapshot(current, snapshot, false);
    const info: SongStage = {
      token: randomUUID(), intent: 'merge', source: 'Authenticated v2 website download',
      date: snapshot.exportedAt, count: snapshot.songCount, summary: plan.summary,
    };
    staged = { info, generation: current.generation, source: 'authenticated-website-v2', value: snapshot, raw };
    return structuredClone(info);
  });
}

export function listSongBackups(): Promise<SongHistoryItem[]> {
  return serialized(async () => {
    await load();
    const index = await readIndex();
    const items: SongHistoryItem[] = [];
    for (const id of index.backups) {
      const saved = parseBackup(parseJson(await readUtf8(path.join(historyDir(), id))));
      items.push({ id, date: saved.createdAt, count: saved.library.songs.length });
    }
    return items;
  });
}

export function stageManagedBackup(id: unknown): Promise<SongStage> {
  return serialized(async () => {
    await load();
    staged = null;
    const index = await readIndex();
    if (typeof id !== 'string' || !index.backups.includes(id)) throw new Error('The selected app-managed backup is unavailable.');
    const raw = await readUtf8(path.join(historyDir(), id));
    const saved = parseBackup(parseJson(raw));
    const info: SongStage = { token: randomUUID(), intent: 'restore', source: 'App-managed backup', date: saved.createdAt,
      count: saved.library.songs.length, summary: 'Restore replaces all Presenter songs, review data, hidden songs, the current schedule and saved schedules.' };
    staged = { info, generation: state().generation, source: path.join(historyDir(), id), value: saved, raw };
    return structuredClone(info);
  });
}

export function applyStagedSongs(token: unknown): Promise<SongOperationResult> {
  return serialized(async () => {
    await load();
    if (!staged || token !== staged.info.token || staged.generation !== state().generation) throw new Error('The staged file expired or songs changed. Stage it again.');
    const currentStage = staged;
    const current = state();
    if (currentStage.raw) await ensureImportDiskSpace(Buffer.byteLength(currentStage.raw, 'utf8'));
    const index = await readIndex();
    const previousBackup = JSON.stringify(backup(current));
    const backupName = await createHistory('backup', previousBackup);
    let importName: string | undefined;
    let next: SongLibrary;
    let message: string;
    if (currentStage.info.intent === 'restore') {
      next = structuredClone((currentStage.value as Backup).library);
      next.generation = current.generation + 1;
      message = 'Song backup restored. Current Live output was not changed.';
    } else {
      const plan = applySnapshot(current, currentStage.value as WebsiteSnapshot, currentStage.info.intent === 'replace');
      next = plan.library;
      message = plan.summary;
      importName = await createHistory('import', currentStage.raw);
    }
    const saved = await commitWithHistory(current, next, index, { backups: backupName, imports: importName ?? null });
    return { library: saved.library, message: message + saved.warning };
  });
}

export function resetSongs(confirmation: unknown): Promise<SongOperationResult> {
  return serialized(async () => {
    await load();
    if (confirmation !== 'RESET') throw new Error('Type RESET to confirm.');
    const current = state();
    const index = await readIndex();
    const name = await createHistory('backup', JSON.stringify(backup(current)));
    const next = empty(); next.generation = current.generation + 1;
    const saved = await commitWithHistory(current, next, index, { backups: name, imports: null });
    return { library: saved.library, message: 'Song library and song schedule reset. Current Live output was not changed.' + saved.warning };
  });
}

export async function exportSongBackup(window: BrowserWindow): Promise<string | null> {
  await enqueue(load);
  const choice = await dialog.showSaveDialog(window, { title: 'Save Presenter song backup', defaultPath: 'bethel-presenter-songs-backup.json',
    filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (choice.canceled) return null;
  const file = choice.filePath;
  if (!file || withinUserData(file)) throw new Error('Choose a destination outside app-managed song data.');
  return serialized(async () => {
    await load();
    const index = await readIndex();
    const data = JSON.stringify(backup(state()), null, 2);
    if (Buffer.byteLength(data, 'utf8') > maxBytes) throw new Error('Backup exceeds the 64 MB limit.');
    const name = await createHistory('backup', data);
    await writeExport(file, data);
    let historyWarning: string;
    try { historyWarning = await finishHistory(index, { backups: name }); }
    catch (error) { throw new Error('The backup was exported, but app-managed history could not be finalized.', { cause: error }); }
    return 'Song backup exported and structurally verified. A restore round trip has not been tested.' + historyWarning;
  });
}

export async function exportSongSubmission(window: BrowserWindow, ids: unknown): Promise<string | null> {
  const data = await enqueue(async () => {
    await load();
    if (!Array.isArray(ids) || !ids.length || ids.length > 100_000 || ids.some((id: unknown) => typeof id !== 'string') ||
        new Set(ids).size !== ids.length) throw new Error('Choose at least one distinct song for export.');
    const current = state();
    const byId = new Map(current.songs.map((song) => [song.id, song]));
    const selected = ids.map((id: string) => {
      const song = byId.get(id);
      if (!song || song.hidden || (song.origin === 'website' && !song.local)) throw new Error('Only local songs and locally edited website songs can be submitted.');
      if (song.website?.incoming) throw new Error('Resolve website conflicts before exporting a correction.');
      return {
        presenterId: song.id,
        websiteBase: song.website ? { libraryId: song.website.libraryId, songId: song.website.base.id,
          version: song.website.base.version, revision: song.website.base.revision } : null,
        content: songContent(song),
      };
    });
    const value = { format: 'bethel-presenter-songs', version: 1, intent: 'presenter-submission',
      createdAt: new Date().toISOString(), songCount: selected.length, songs: selected };
    const text = JSON.stringify(value, null, 2);
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new Error('Submission exceeds the 64 MB limit.');
    return text;
  });
  const choice = await dialog.showSaveDialog(window, { title: 'Export songs for website review',
    defaultPath: 'bethel-presenter-song-submission.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (choice.canceled) return null;
  if (!choice.filePath || withinUserData(choice.filePath)) throw new Error('Choose a destination outside app-managed song data.');
  await writeExport(choice.filePath, data);
  return 'Submission exported. The website does not yet support importing this format; nothing was uploaded.';
}
