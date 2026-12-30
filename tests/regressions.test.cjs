'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { loadModules } = require('./stub-electron.cjs');

const key = (letter) => `bph1.${letter.repeat(22)}.${letter.repeat(43)}`;
const pause = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); });
const soon = (promise) => Promise.race([promise, pause(2000).then(() => { throw new Error('Still waiting for an open file dialog.'); })]);

function songLibrary(generation) {
  const slides = [{ kind: 'Verse', label: 'Verse 1', text: 'Invented line' }];
  return { version: 1, generation, schedule: ['fictional'], songs: [{ id: 'fictional', origin: 'local', website: null, hidden: false,
    acknowledged: false, reviewed: false, issues: [], local: { title: 'Fictional', titleTamil: null, author: null, copyright: null, slides } }] };
}

test('a rejected branch key or address changes neither saved setting', async (t) => {
  const main = loadModules(t, ['songSync', 'branchKey']);
  await main.configureWebsiteSync('https://old.example', key('A'));
  await assert.rejects(main.configureWebsiteSync('https://new.example', 'not-a-key'), /valid branch key/);
  assert.equal(await main.websiteEndpoint(), 'https://old.example');
  await assert.rejects(main.configureWebsiteSync('http://new.example', key('B')), /HTTPS/);
  assert.equal(await main.getBranchKey(), key('A'));
  await main.configureWebsiteSync('https://new.example', '');
  assert.equal(await main.websiteEndpoint(), 'https://new.example');
  assert.equal(await main.getBranchKey(), key('A'));
});

test('songs stay readable while a file dialog is open, and reading is not a library change', async (t) => {
  const main = loadModules(t, ['songs']);
  await main.updateSongs(songLibrary(0), 0);
  const before = main.songOperationState();
  await main.getSongs();
  assert.deepEqual(main.songOperationState(), before);

  for (const [name, method, start] of [['open', 'showOpenDialog', () => main.stageSongs({}, 'restore')],
    ['backup', 'showSaveDialog', () => main.exportSongBackup({})], ['submission', 'showSaveDialog', () => main.exportSongSubmission({}, ['fictional'])]]) {
    let cancel;
    const opened = new Promise((resolve) => {
      main.electron.dialog[method] = () => { resolve(); return new Promise((done) => { cancel = () => done({ canceled: true, filePaths: [] }); }); };
    });
    const operation = start();
    await soon(opened);
    assert.equal((await soon(main.getSongs())).songs.length, 1, name);
    assert.equal(main.songOperationState().pending, 0, name);
    cancel();
    assert.equal(await operation, null, name);
  }

  const file = path.join(path.dirname(main.userData), `${path.basename(main.userData)}-backup.json`);
  t.after(() => fs.rm(file, { force: true }));
  main.electron.dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
  main.electron.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  assert.match(await main.exportSongBackup({}), /exported/);
  const stage = await main.stageSongs({}, 'restore');
  assert.equal(stage.count, 1);
  assert.equal((await main.applyStagedSongs(stage.token)).library.songs[0].id, 'fictional');
});

test('a Bible import counts as a change only after a file is chosen', async (t) => {
  const main = loadModules(t, ['bible']);
  let changes = 0;
  const change = (action) => { changes += 1; return action(); };
  main.electron.dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
  assert.equal(await main.importBible({}, 'english', change), null);
  assert.equal(changes, 0);
  const file = path.join(__dirname, '..', 'resources', 'bibles', 'kjv.db');
  main.electron.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  assert.equal((await main.importBible({}, 'english', change)).editions[0].error, null);
  assert.equal(changes, 1);
  assert.deepEqual((await fs.readdir(main.userData)).filter((name) => name.endsWith('.tmp')), []);
});

test('missing artwork and malformed addresses do not mark the remote service as failed', { timeout: 30_000 }, async (t) => {
  const main = loadModules(t, ['remoteAccess', 'remoteService']);
  await main.saveRemoteCode('fictional-code');
  await main.startRemote('127.0.0.1', () => ({ status: 'stopped' }), () => [], async () => 'unknown', async () => null, () => {});
  t.after(() => main.stopRemote());
  const status = (target) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: 47836, path: target, agent: false }, (response) => { response.resume(); resolve(response.statusCode); }).on('error', reject);
  });
  assert.equal(await status('/obs/art/custom-00000000-0000-4000-8000-000000000000'), 404);
  assert.equal(await status('/obs/art/unknown'), 404);
  assert.equal(await status('//'), 404);
  assert.equal(await status('/remote'), 200);
  assert.equal((await main.remoteStatus()).error, null);
});
