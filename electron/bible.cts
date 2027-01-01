import { app, dialog, BrowserWindow } from 'electron';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs = require('node:fs/promises');
import path = require('node:path');
import { renameWithRetry } from './atomicRename.cjs';
import { parseBibleReference, searchText } from '../shared/bibleReference';
import type { BibleEdition, BibleFindResult, BibleFound, BibleLanguage, BibleLibrary, BibleVerse } from '../shared/display';

const languages: BibleLanguage[] = ['tamil', 'english', 'malayalam', 'hindi', 'telugu'];
type Entry = { id: string; language: BibleLanguage; file: string };
type Approval = { primaryId: string; secondaryId: string; primaryStamp: string; secondaryStamp: string };
type Library = { version: 2; entries: Entry[]; primaryId: string | null; secondaryId: string | null; approval: Approval | null };
const configPath = () => path.join(app.getPath('userData'), 'bible-files.json');
const emptyLibrary = (): Library => ({ version: 2, entries: [], primaryId: null, secondaryId: null, approval: null });
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isLanguage = (value: unknown): value is BibleLanguage => typeof value === 'string' && languages.some((language) => language === value);
const isId = (value: unknown): value is string | null => value === null || (typeof value === 'string' && value.length > 0);

function editionPath(entry: Entry): string {
  const bundled = entry.id === 'bundled-tamil' && entry.language === 'tamil' && entry.file === 'bundled:tamil' ? 'tamil.db'
    : entry.id === 'bundled-english' && entry.language === 'english' && entry.file === 'bundled:english' ? 'kjv.db' : null;
  if (!bundled) return entry.file;
  return path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), app.isPackaged ? 'bibles' : path.join('resources', 'bibles'), bundled);
}

export async function initializeDefaultBibles(): Promise<void> {
  try {
    await fs.access(configPath());
    return;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('Could not access Bible settings.', { cause: error });
  }
  const primary: Entry = { id: 'bundled-tamil', language: 'tamil', file: 'bundled:tamil' };
  const secondary: Entry = { id: 'bundled-english', language: 'english', file: 'bundled:english' };
  const first = readEdition(primary);
  const second = readEdition(secondary);
  if (first.books.length !== second.books.length) throw new Error('Bundled Bibles have different book lists.');
  const primaryStamp = await stamp(editionPath(primary));
  const secondaryStamp = await stamp(editionPath(secondary));
  compareReferences(primary, secondary, first.books.length);
  if (await stamp(editionPath(primary)) !== primaryStamp || await stamp(editionPath(secondary)) !== secondaryStamp) {
    throw new Error('Bundled Bibles changed while being checked.');
  }
  const library: Library = {
    version: 2, entries: [primary, secondary], primaryId: primary.id, secondaryId: secondary.id,
    approval: { primaryId: primary.id, secondaryId: secondary.id, primaryStamp, secondaryStamp },
  };
  try {
    await fs.writeFile(configPath(), JSON.stringify(library), { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw new Error('Could not initialize the bundled Bibles.', { cause: error });
  }
}

async function loadLibrary(): Promise<Library> {
  let contents: string;
  try {
    contents = await fs.readFile(configPath(), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyLibrary();
    throw new Error('Could not read the Bible library settings.', { cause: error });
  }
  let parsed: unknown;
  try { parsed = JSON.parse(contents); } catch (error) {
    throw new Error('Bible library settings are invalid.', { cause: error });
  }
  if (!isRecord(parsed)) throw new Error('Bible library settings are invalid.');
  if (parsed.version === undefined) {
    const library = emptyLibrary();
    for (const language of ['tamil', 'english'] as const) {
      const file = parsed[language];
      if (file !== undefined && typeof file !== 'string') throw new Error('Bible library settings are invalid.');
      if (typeof file === 'string' && file) {
        const id = `legacy-${language}`;
        library.entries.push({ id, language, file });
        if (language === 'tamil') library.primaryId = id;
        else library.secondaryId = id;
      }
    }
    return library;
  }
  if (parsed.version !== 2 || !Array.isArray(parsed.entries) || !isId(parsed.primaryId) || !isId(parsed.secondaryId)) {
    throw new Error('Bible library settings are invalid or from an unsupported version.');
  }
  const entries: Entry[] = [];
  for (const entry of parsed.entries) {
    if (!isRecord(entry) || typeof entry.id !== 'string' || !entry.id || !isLanguage(entry.language) ||
        typeof entry.file !== 'string' || !entry.file || entries.some((item) => item.id === entry.id)) {
      throw new Error('Bible library settings are invalid.');
    }
    entries.push({ id: entry.id, language: entry.language, file: entry.file });
  }
  let approval: Approval | null = null;
  if (parsed.approval !== null) {
    const value = parsed.approval;
    if (!isRecord(value) || typeof value.primaryId !== 'string' || typeof value.secondaryId !== 'string' ||
        typeof value.primaryStamp !== 'string' || typeof value.secondaryStamp !== 'string') {
      throw new Error('Bible library settings are invalid.');
    }
    approval = { primaryId: value.primaryId, secondaryId: value.secondaryId, primaryStamp: value.primaryStamp, secondaryStamp: value.secondaryStamp };
  }
  return { version: 2, entries, primaryId: parsed.primaryId, secondaryId: parsed.secondaryId, approval };
}

async function saveLibrary(library: Library): Promise<void> {
  const temp = `${configPath()}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temp, JSON.stringify(library), { encoding: 'utf8', flag: 'wx' });
    await renameWithRetry(temp, configPath());
  } finally { await fs.rm(temp, { force: true }); }
}

function openBible(file: string): DatabaseSync {
  return new DatabaseSync(file, { readOnly: true, allowExtension: false });
}

function readEdition(entry: Entry): BibleEdition {
  const db = openBible(editionPath(entry));
  try {
    const row = db.prepare('SELECT title, copyrights, booknames FROM configuration LIMIT 1').get();
    if (!row || typeof row.title !== 'string' || typeof row.booknames !== 'string') throw new Error('Missing Bible information.');
    const names = row.booknames.split(',');
    const books = names.map((name, index) => {
      const trimmed = name.trim();
      const start = ["'", '"'].includes(trimmed[0]);
      const end = ["'", '"'].includes(trimmed[trimmed.length - 1]);
      if (start && end && trimmed[0] === trimmed[trimmed.length - 1]) return trimmed.slice(1, -1).trim();
      if (!start && end && index === 0) return trimmed.slice(0, -1).trim();
      if (start && !end && index === names.length - 1) return trimmed.slice(1).trim();
      throw new Error('Unsupported book-name format.');
    });
    if (!books.length || books.length > 200 || books.some((name) => !name || name.length > 120)) throw new Error('Invalid Bible book names.');
    db.prepare('SELECT bookNum, chNum, verseNum, word FROM words LIMIT 1').get();
    return { id: entry.id, language: entry.language, title: row.title, copyright: typeof row.copyrights === 'string' ? row.copyrights : '', books, error: null };
  } finally { db.close(); }
}

async function stamp(file: string): Promise<string> {
  const stats = await fs.stat(file);
  if (!stats.isFile()) throw new Error('The selected Bible path is not a file.');
  return `${stats.size}:${stats.mtimeMs}`;
}

async function readyEntries(library: Library): Promise<[Entry, Entry]> {
  const primary = library.entries.find((item) => item.id === library.primaryId);
  const secondary = library.entries.find((item) => item.id === library.secondaryId);
  const approval = library.approval;
  if (!primary || !secondary || primary.id === secondary.id || !approval ||
      approval.primaryId !== primary.id || approval.secondaryId !== secondary.id) {
    throw new Error('Choose and confirm both Bibles in Bible settings.');
  }
  if (await stamp(editionPath(primary)) !== approval.primaryStamp || await stamp(editionPath(secondary)) !== approval.secondaryStamp) {
    throw new Error('A Bible file changed. Review and confirm the pair again in Bible settings.');
  }
  return [primary, secondary];
}

export async function getBibleLibrary(): Promise<BibleLibrary> {
  const library = await loadLibrary();
  const editions = library.entries.map((entry) => {
    try { return readEdition(entry); } catch (error) {
      return { id: entry.id, language: entry.language, title: path.basename(entry.file), copyright: '', books: [], error: `Cannot open ${entry.language} Bible: ${error instanceof Error ? error.message : String(error)}` };
    }
  });
  let notice: string | null = null;
  try { await readyEntries(library); } catch (error) {
    notice = error instanceof Error ? error.message : String(error);
  }
  const unavailable = editions.find((edition) => edition.error && (edition.id === library.primaryId || edition.id === library.secondaryId));
  if (unavailable) notice = unavailable.error;
  return { editions, primaryId: library.primaryId, secondaryId: library.secondaryId, ready: notice === null, notice };
}

// The change is marked only after a file is chosen, so phones can still present verses while the dialog is open.
export async function importBible(window: BrowserWindow, language: unknown,
  change: (action: () => Promise<BibleLibrary>) => Promise<BibleLibrary>): Promise<BibleLibrary | null> {
  if (!isLanguage(language)) throw new Error('Select a Bible language.');
  const result = await dialog.showOpenDialog(window, {
    title: `Choose ${language} Bible database`, properties: ['openFile'],
    filters: [{ name: 'SQLite Bible database', extensions: ['db', 'sqlite', 'sqlite3'] }],
  });
  if (result.canceled) return null;
  const file = result.filePaths[0];
  if (!file) throw new Error('No Bible file was selected.');
  return change(() => addBible(file, language));
}

async function addBible(file: string, language: BibleLanguage): Promise<BibleLibrary> {
  const library = await loadLibrary();
  if (library.entries.some((item) => path.resolve(editionPath(item)).toLowerCase() === path.resolve(file).toLowerCase())) {
    throw new Error('This Bible file is already in the library.');
  }
  const entry: Entry = { id: randomUUID(), language, file };
  readEdition(entry);
  library.entries.push(entry);
  if (language === 'tamil' && !library.primaryId) library.primaryId = entry.id;
  if (language === 'english' && !library.secondaryId) library.secondaryId = entry.id;
  await saveLibrary(library);
  return getBibleLibrary();
}

export async function removeBible(id: unknown): Promise<BibleLibrary> {
  if (typeof id !== 'string' || !id) throw new Error('Select a Bible to remove.');
  const library = await loadLibrary();
  if (!library.entries.some((item) => item.id === id)) throw new Error('The Bible is no longer in the library.');
  library.entries = library.entries.filter((item) => item.id !== id);
  if (library.primaryId === id) library.primaryId = null;
  if (library.secondaryId === id) library.secondaryId = null;
  if (library.approval?.primaryId === id || library.approval?.secondaryId === id) library.approval = null;
  await saveLibrary(library);
  return getBibleLibrary();
}

function compareReferences(primary: Entry, secondary: Entry, bookCount: number): void {
  const first = openBible(editionPath(primary));
  try {
    const second = openBible(editionPath(secondary));
    try {
      const query = 'SELECT bookNum, chNum, verseNum FROM words ORDER BY bookNum, chNum, verseNum';
      const a = first.prepare(query).iterate()[Symbol.iterator]();
      const b = second.prepare(query).iterate()[Symbol.iterator]();
      let previous = '';
      let count = 0;
      try {
        for (;;) {
          const left = a.next();
          const right = b.next();
          if (left.done || right.done) {
            if (left.done !== right.done || count === 0) throw new Error('These Bibles do not have matching verse references.');
            break;
          }
          const values = [left.value.bookNum, left.value.chNum, left.value.verseNum];
          if (values.some((value, index) => typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > (index === 0 ? bookCount : 1000)) ||
              values.some((value, index) => value !== [right.value.bookNum, right.value.chNum, right.value.verseNum][index])) {
            throw new Error('These Bibles do not have matching verse references.');
          }
          const key = values.join(':');
          if (key === previous) throw new Error('A Bible contains duplicate verse references.');
          previous = key;
          count += 1;
        }
      } finally { a.return?.(); b.return?.(); }
    } finally { second.close(); }
  } finally { first.close(); }
}

export async function setBibleRoles(primaryId: unknown, secondaryId: unknown, confirmed: unknown): Promise<BibleLibrary> {
  if (typeof primaryId !== 'string' || typeof secondaryId !== 'string' || !primaryId || !secondaryId || primaryId === secondaryId) {
    throw new Error('Choose two different Bibles.');
  }
  if (confirmed !== true) throw new Error('Confirm that the Bibles use the same book order and verse meanings.');
  const library = await loadLibrary();
  const primary = library.entries.find((item) => item.id === primaryId);
  const secondary = library.entries.find((item) => item.id === secondaryId);
  if (!primary || !secondary) throw new Error('A selected Bible is no longer in the library.');
  const primaryEdition = readEdition(primary);
  const secondaryEdition = readEdition(secondary);
  if (primaryEdition.books.length !== secondaryEdition.books.length) throw new Error('These Bibles have different book lists and cannot be paired.');
  const primaryStamp = await stamp(editionPath(primary));
  const secondaryStamp = await stamp(editionPath(secondary));
  compareReferences(primary, secondary, primaryEdition.books.length);
  if (await stamp(editionPath(primary)) !== primaryStamp || await stamp(editionPath(secondary)) !== secondaryStamp) {
    throw new Error('A Bible file changed while checking it. Try again.');
  }
  library.primaryId = primaryId;
  library.secondaryId = secondaryId;
  library.approval = { primaryId, secondaryId, primaryStamp, secondaryStamp };
  await saveLibrary(library);
  return getBibleLibrary();
}

function validateReference(book: unknown, chapter?: unknown): asserts book is number {
  if (typeof book !== 'number' || !Number.isSafeInteger(book) || book < 1 || book > 200 ||
      (chapter !== undefined && (typeof chapter !== 'number' || !Number.isSafeInteger(chapter) || chapter < 1 || chapter > 1000))) {
    throw new Error('Select a valid Bible reference.');
  }
}

export async function getBibleChapters(book: unknown): Promise<number[]> {
  validateReference(book);
  const [primary] = await readyEntries(await loadLibrary());
  const db = openBible(editionPath(primary));
  try {
    return db.prepare('SELECT DISTINCT chNum FROM words WHERE bookNum = ? ORDER BY chNum').all(book).map((row) => {
      if (typeof row.chNum !== 'number' || !Number.isSafeInteger(row.chNum) || row.chNum < 1 || row.chNum > 1000) throw new Error('Invalid Bible chapter data.');
      return row.chNum;
    });
  } finally { db.close(); }
}

export async function getBibleVerses(book: unknown, chapter: unknown): Promise<BibleVerse[]> {
  validateReference(book, chapter);
  if (typeof chapter !== 'number') throw new Error('Select a valid chapter.');
  const entries = await readyEntries(await loadLibrary());
  const verses = new Map<number, BibleVerse>();
  for (const [index, entry] of entries.entries()) {
    const role = index === 0 ? 'primary' : 'secondary';
    const seen = new Set<number>();
    const db = openBible(editionPath(entry));
    try {
      for (const row of db.prepare('SELECT verseNum, word FROM words WHERE bookNum = ? AND chNum = ? ORDER BY verseNum').all(book, chapter)) {
        if (typeof row.verseNum !== 'number' || !Number.isSafeInteger(row.verseNum) || row.verseNum < 1 || row.verseNum > 1000 ||
            typeof row.word !== 'string' || row.word.length > 3000) throw new Error(`Invalid ${role} Bible verse data.`);
        if (seen.has(row.verseNum)) throw new Error(`Duplicate ${role} Bible verse.`);
        seen.add(row.verseNum);
        const verse = verses.get(row.verseNum) ?? { number: row.verseNum, primary: null, secondary: null };
        verse[role] = row.word.replace(/\s+/g, ' ').trim() || null;
        verses.set(row.verseNum, verse);
      }
    } finally { db.close(); }
  }
  return [...verses.values()].sort((a, b) => a.number - b.number);
}

type IndexedVerse = { book: number; chapter: number; verse: number; text: [string | null, string | null]; plain: [string, string] };
type BibleIndex = { ids: [string, string]; books: [string[], string[]]; verses: IndexedVerse[]; byChapter: Map<string, IndexedVerse[]> };
let bibleIndex: { key: string; value: Promise<BibleIndex> } | null = null;
const foundLimit = 100;

// The pair is read once and kept, so searching while typing does not reopen the files.
async function indexedPair(): Promise<BibleIndex> {
  const entries = await readyEntries(await loadLibrary());
  const key = JSON.stringify(await Promise.all(entries.map(async (entry) => [entry.id, await stamp(editionPath(entry))])));
  if (bibleIndex?.key !== key) {
    const next = { key, value: readPair(entries) };
    bibleIndex = next;
    next.value.catch(() => { if (bibleIndex === next) bibleIndex = null; });
  }
  return bibleIndex.value;
}

async function readPair(entries: Awaited<ReturnType<typeof readyEntries>>): Promise<BibleIndex> {
  let rows = 0;
  const verses = new Map<string, IndexedVerse>();
  for (const [role, entry] of entries.entries()) {
    const db = openBible(editionPath(entry));
    try {
      for (const row of db.prepare('SELECT bookNum, chNum, verseNum, word FROM words').iterate()) {
        if (typeof row.bookNum !== 'number' || typeof row.chNum !== 'number' || typeof row.verseNum !== 'number' ||
            typeof row.word !== 'string' || row.word.length > 3000) throw new Error('A Bible contains invalid verse data.');
        const id = `${row.bookNum}:${row.chNum}:${row.verseNum}`;
        const verse = verses.get(id) ?? { book: row.bookNum, chapter: row.chNum, verse: row.verseNum, text: [null, null], plain: ['', ''] };
        verse.text[role] = row.word.replace(/\s+/g, ' ').trim() || null;
        verse.plain[role] = searchText(row.word);
        verses.set(id, verse);
        // Slides and phones are served between groups of rows.
        if (++rows % 1000 === 0) await new Promise((resolve) => { setImmediate(resolve); });
      }
    } finally { db.close(); }
  }
  const list = [...verses.values()].sort((a, b) => a.book - b.book || a.chapter - b.chapter || a.verse - b.verse);
  const byChapter = new Map<string, IndexedVerse[]>();
  for (const verse of list) {
    const id = `${verse.book}:${verse.chapter}`;
    const chapter = byChapter.get(id);
    if (chapter) chapter.push(verse); else byChapter.set(id, [verse]);
  }
  return { ids: [entries[0].id, entries[1].id], books: [readEdition(entries[0]).books, readEdition(entries[1]).books], verses: list, byChapter };
}

// Finds a typed reference ("jn 3 16") and, for words, the verses containing all of them in either Bible.
export async function findInBible(query: unknown): Promise<BibleFindResult> {
  if (typeof query !== 'string' || query.length > 200) throw new Error('Type a shorter reference or phrase.');
  const index = await indexedPair();
  const result: BibleFindResult = { primaryId: index.ids[0], secondaryId: index.ids[1], references: [], matches: [], total: 0, message: null };
  if (!query.trim()) return result;
  const found = (book: number, chapter: number, verse: IndexedVerse | null, endVerse: number | null): BibleFound => {
    const place = verse ? `${chapter}:${verse.verse}${endVerse ? `-${endVerse}` : ''}` : String(chapter);
    return { book, chapter, verse: verse?.verse ?? null, endVerse, primaryReference: `${index.books[0][book - 1]} ${place}`,
      secondaryReference: `${index.books[1][book - 1]} ${place}`, primary: verse?.text[0] ?? null, secondary: verse?.text[1] ?? null };
  };
  const parsed = parseBibleReference(query, index.books[0].map((name, at) => ({ number: at + 1, names: [name, index.books[1][at]] })));
  for (const reference of parsed.slice(0, 8)) {
    let { chapter, verse } = reference;
    // "Jude 5" means verse 5, because Jude has only one chapter.
    if (chapter !== null && verse === null && chapter > 1 && !index.byChapter.has(`${reference.book}:2`)) { verse = chapter; chapter = 1; }
    const verses = index.byChapter.get(`${reference.book}:${chapter ?? 1}`);
    const name = index.books[0][reference.book - 1];
    if (!verses) { result.message ??= `${name} has no chapter ${chapter}.`; continue; }
    const match = verse === null ? null : verses.find((item) => item.verse === verse);
    if (match === undefined) { result.message ??= `${name} ${chapter} has no verse ${verse}; it ends at ${verses[verses.length - 1].verse}.`; continue; }
    const end = reference.endVerse ? Math.min(reference.endVerse, verses[verses.length - 1].verse) : null;
    result.references.push(found(reference.book, chapter ?? 1, match, end && match && end > match.verse ? end : null));
  }
  if (result.references.length) result.message = null;
  const phrase = searchText(query);
  const words = [...new Set(phrase.split(' '))].filter(Boolean);
  if (phrase.replace(/ /g, '').length < 3 || (parsed.length > 0 && /\d/.test(query))) return result;
  const exact: IndexedVerse[] = [], loose: IndexedVerse[] = [];
  for (const verse of index.verses) {
    if (verse.plain.some((text) => text.includes(phrase))) exact.push(verse);
    else if (words.length > 1 && verse.plain.some((text) => words.every((word) => text.includes(word)))) loose.push(verse);
  }
  result.total = exact.length + loose.length;
  result.matches = [...exact, ...loose].slice(0, foundLimit).map((verse) => found(verse.book, verse.chapter, verse, null));
  if (!result.total && !result.references.length) result.message ??= 'Nothing found. Check the spelling or try fewer words.';
  return result;
}
