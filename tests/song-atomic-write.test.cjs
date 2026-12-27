const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const Module = require('node:module');

const songsModule = path.join(__dirname, '..', 'dist-electron', 'electron', 'songs.cjs');
const snapshot = (version) => JSON.stringify({
  format: 'bethel-presenter-songs', version: 1, intent: 'website-full-snapshot',
  libraryId: 'fictional-library', snapshotId: `fictional-snapshot-${version}`,
  exportedAt: '2026-12-24T00:00:00.000Z', songCount: 1,
  songs: [{
    id: 'fictional-song', version, revision: null, title: `Fictional version ${version}`,
    titleTamil: null, author: null, copyright: null, reviewStatus: 'unverified',
    warnings: [], sections: [{ kind: 'verse', label: 'Verse 1', text: 'Invented fixture line' }],
  }],
});

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(__dirname, '.song-atomic-'));
  const load = Module._load;
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  const rename = fs.rename;
  t.after(async () => {
    fs.rename = rename;
    Object.defineProperty(process, 'platform', platform);
    delete require.cache[songsModule];
    await fs.rm(root, { recursive: true, force: true });
  });
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  let songs;
  try {
    Module._load = function (request, parent, main) {
      if (request === 'electron') return {
        app: { getPath(name) { assert.equal(name, 'userData'); return root; } }, dialog: {},
      };
      return load.call(this, request, parent, main);
    };
    delete require.cache[songsModule];
    songs = require(songsModule);
  } finally {
    Module._load = load;
  }
  for (let version = 1; version <= 3; version++) {
    const staged = await songs.stageDownloadedWebsiteSnapshot(snapshot(version));
    await songs.applyStagedSongs(staged.token);
  }
  const directory = path.join(root, 'songs');
  const history = path.join(directory, 'history');
  const indexFile = path.join(history, 'index.json');
  const before = await songs.getSongs();
  const index = await fs.readFile(indexFile, 'utf8');
  const historyBytes = new Map(await Promise.all(
    [...JSON.parse(index).imports, ...JSON.parse(index).backups].map(async (name) =>
      [name, await fs.readFile(path.join(history, name), 'utf8')]),
  ));
  return { songs, directory, history, indexFile, before, index, historyBytes, rename };
}

async function assertClean(f) {
  for (const directory of [f.directory, f.history]) {
    assert.deepEqual((await fs.readdir(directory)).filter((name) => name.endsWith('.tmp')), []);
  }
  await assert.rejects(fs.access(path.join(f.directory, 'operation.json')), { code: 'ENOENT' });
}

test('saved schedules survive merge, managed backup and restore', async (t) => {
  const f = await fixture(t);
  const initial = await f.songs.getSongs();
  const id = initial.songs[0].id;
  const next = { ...initial, version: 3, savedSchedules: [{ name: 'Sunday', songs: [{ id, title: 'Fictional version 3' }] }] };
  const saved = await f.songs.updateSongs(next, initial.generation);
  const staged = await f.songs.stageDownloadedWebsiteSnapshot(snapshot(4));
  const merged = (await f.songs.applyStagedSongs(staged.token)).library;
  assert.deepEqual(merged.savedSchedules, saved.savedSchedules);
  const backups = await f.songs.listSongBackups();
  const restore = await f.songs.stageManagedBackup(backups[0].id);
  const restored = (await f.songs.applyStagedSongs(restore.token)).library;
  assert.deepEqual(restored.savedSchedules, saved.savedSchedules);
  assert.equal(restored.songs[0].website.base.version, 3);
  await assert.rejects(f.songs.updateSongs({ version: 1, generation: restored.generation, songs: restored.songs, schedule: restored.schedule }, restored.generation), /discard saved schedules/i);
  await assertClean(f);
});

for (const [code, target] of [['EPERM', 'operation.json'], ['EACCES', 'library.json'], ['EBUSY', 'index.json']]) {
  test(`merge retries transient Windows ${code} replacing ${target} atomically`, async (t) => {
    const f = await fixture(t);
    const staged = await f.songs.stageDownloadedWebsiteSnapshot(snapshot(4));
    let attempts = 0;
    let source;
    let previous;
    fs.rename = async (temporary, destination) => {
      if (path.basename(destination) === target && attempts < 3 &&
          (target !== 'operation.json' || JSON.parse(await fs.readFile(temporary, 'utf8')).phase === 'committed')) {
        attempts++;
        if (attempts === 1) {
          source = temporary;
          try { previous = await fs.readFile(destination, 'utf8'); }
          catch (error) { if (error.code !== 'ENOENT') throw error; }
        }
        assert.equal(temporary, source);
        assert.ok((await fs.stat(temporary)).isFile());
        if (previous !== undefined) assert.equal(await fs.readFile(destination, 'utf8'), previous);
        else await assert.rejects(fs.access(destination), { code: 'ENOENT' });
        if (attempts < 3) throw Object.assign(new Error('Fictional sharing violation'), { code });
      }
      return f.rename(temporary, destination);
    };
    const result = await f.songs.applyStagedSongs(staged.token);
    assert.equal(attempts, 3);
    assert.equal(result.library.generation, f.before.generation + 1);
    assert.equal(result.library.songs[0].website.base.title, 'Fictional version 4');
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.directory, 'library.json'), 'utf8')), result.library);
    const index = JSON.parse(await fs.readFile(f.indexFile, 'utf8'));
    assert.equal(index.imports.length, 3);
    assert.equal(index.backups.length, 3);
    for (const names of [JSON.parse(f.index).imports, JSON.parse(f.index).backups]) {
      await assert.rejects(fs.access(path.join(f.history, names[2])), { code: 'ENOENT' });
    }
    await assertClean(f);
  });
}

for (const [code, platform, expectedAttempts] of [
  ['EPERM', 'win32', 5], ['EACCES', 'win32', 5], ['EBUSY', 'win32', 5],
  ['EIO', 'win32', 1], ['ENOSPC', 'win32', 1], ['EPERM', 'linux', 1],
]) {
  test(`failed committed journal write (${platform} ${code}) preserves rollback and reports final error`, async (t) => {
    const f = await fixture(t);
    Object.defineProperty(process, 'platform', { configurable: true, value: platform });
    const staged = await f.songs.stageDownloadedWebsiteSnapshot(snapshot(4));
    const failure = Object.assign(new Error(`Fictional persistent ${code}`), { code });
    let attempts = 0;
    let source;
    let previous;
    fs.rename = async (temporary, destination) => {
      if (path.basename(destination) === 'operation.json' &&
          JSON.parse(await fs.readFile(temporary, 'utf8')).phase === 'committed') {
        attempts++;
        if (attempts === 1) { source = temporary; previous = await fs.readFile(destination, 'utf8'); }
        assert.equal(temporary, source);
        assert.equal(await fs.readFile(destination, 'utf8'), previous);
        throw failure;
      }
      return f.rename(temporary, destination);
    };
    await assert.rejects(f.songs.applyStagedSongs(staged.token), (error) => {
      assert.match(error.message, /prior library was restored and history was not pruned/);
      assert.equal(error.cause, failure);
      return true;
    });
    assert.equal(attempts, expectedAttempts);
    assert.deepEqual(await f.songs.getSongs(), f.before);
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.directory, 'library.json'), 'utf8')), f.before);
    assert.equal(await fs.readFile(f.indexFile, 'utf8'), f.index);
    for (const [name, bytes] of f.historyBytes) assert.equal(await fs.readFile(path.join(f.history, name), 'utf8'), bytes);
    await assertClean(f);
    fs.rename = f.rename;
    const restaged = await f.songs.stageDownloadedWebsiteSnapshot(snapshot(4));
    assert.equal((await f.songs.applyStagedSongs(restaged.token)).library.generation, f.before.generation + 1);
  });
}

test('managed backup restore survives a transient Windows journal replacement failure', async (t) => {
  const f = await fixture(t);
  const backup = JSON.parse(f.index).backups[1];
  const expected = JSON.parse(await fs.readFile(path.join(f.history, backup), 'utf8')).library;
  const staged = await f.songs.stageManagedBackup(backup);
  let attempts = 0;
  fs.rename = async (temporary, destination) => {
    if (path.basename(destination) === 'operation.json' &&
        JSON.parse(await fs.readFile(temporary, 'utf8')).phase === 'committed') {
      attempts++;
      if (attempts === 1) throw Object.assign(new Error('Fictional restore sharing violation'), { code: 'EPERM' });
    }
    return f.rename(temporary, destination);
  };
  const result = await f.songs.applyStagedSongs(staged.token);
  assert.equal(attempts, 2);
  assert.deepEqual(result.library, { ...expected, generation: f.before.generation + 1 });
  assert.deepEqual(await f.songs.getSongs(), result.library);
  await assertClean(f);
});
