'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

if (!process.env.PRESENTER_V2_TEST_BUILD) throw new Error('Set PRESENTER_V2_TEST_BUILD to the isolated TypeScript output directory.');
const reader = path.join(__dirname, 'song-profile-reader.cjs');

test('production v1 journal recovery uses only a fictional profile and fails closed on invalid state', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'presenter-v1-journals-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const base = {
    id: 'website-song', version: 1, revision: null, title: 'Base', titleTamil: null, author: null, copyright: null,
    reviewStatus: 'unverified', warnings: [], sections: [{ kind: 'verse', label: 'Verse 1', text: 'Original' }],
  };
  const previous = {
    version: 1, generation: 1, schedule: ['song'],
    songs: [{
      id: 'song', origin: 'website', hidden: false, acknowledged: true, reviewed: false,
      local: { title: 'Local edit', titleTamil: null, author: null, copyright: null,
        slides: [{ kind: 'verse', label: 'Verse 1', text: 'Local line' }] },
      website: { libraryId: 'fictional-library', base, incoming: { ...base, version: 2, title: 'Conflict' } },
      issues: [{ id: 'flag', label: 'Verse 1', slide: 0, line: 0, text: 'Local line',
        note: 'Retained note', stale: false, checked: false }],
    }, {
      id: 'hidden', origin: 'website', hidden: true, acknowledged: false, reviewed: false, issues: [], local: null,
      website: { libraryId: 'fictional-library', base: { ...base, id: 'hidden-song' }, incoming: null },
    }],
  };
  const next = structuredClone(previous);
  next.generation = 2;
  next.songs[0].local.title = 'Next local edit';
  const oldNames = [1, 2, 3].map((n) => `backup-${String(n).repeat(8)}-${String(n).repeat(4)}-${String(n).repeat(4)}-${String(n).repeat(4)}-${String(n).repeat(12)}.json`);
  const newName = 'backup-44444444-4444-4444-4444-444444444444.json';
  const index = { version: 1, imports: [], backups: oldNames };
  const unexpected = structuredClone(next);
  unexpected.generation = 3;
  const changedAtPreviousGeneration = structuredClone(previous);
  changedAtPreviousGeneration.songs[0].local.title = 'Unexpected local edit';
  for (const phase of ['prepared', 'prepared-original', 'prepared-newer', 'prepared-different', 'committed', 'invalid']) {
    const profile = path.join(root, phase);
    const songDir = path.join(profile, 'songs');
    const history = path.join(songDir, 'history');
    fs.mkdirSync(history, { recursive: true });
    const disk = phase === 'prepared-original' ? previous : phase === 'prepared-newer' ? unexpected :
      phase === 'prepared-different' ? changedAtPreviousGeneration : next;
    fs.writeFileSync(path.join(songDir, 'library.json'), JSON.stringify(disk));
    fs.writeFileSync(path.join(songDir, 'operation.json'), JSON.stringify({
      version: 1, phase: phase === 'committed' || phase === 'invalid' ? 'committed' : 'prepared', previous,
      targetGeneration: phase === 'invalid' ? 3 : 2, oldIndex: index, additions: { imports: null, backups: newName },
    }));
    fs.writeFileSync(path.join(history, 'index.json'), JSON.stringify(index));
    for (const name of [...oldNames, newName]) fs.writeFileSync(path.join(history, name), 'fictional history');
    const sentinel = path.join(profile, 'live-output-sentinel.txt');
    fs.writeFileSync(sentinel, 'unchanged');
    const journalBytes = fs.readFileSync(path.join(songDir, 'operation.json'));
    const indexBytes = fs.readFileSync(path.join(history, 'index.json'));
    const child = spawnSync(process.execPath, [reader], {
      encoding: 'utf8',
      env: { ...process.env, FICTIONAL_PROFILE: profile, FICTIONAL_BACKUP: '',
        SONGS_MODULE: path.join(process.env.PRESENTER_V2_TEST_BUILD, 'electron', 'songs.cjs') },
    });
    if (phase === 'invalid' || phase === 'prepared-newer' || phase === 'prepared-different') {
      assert.equal(child.status, 1, child.stderr);
      assert.match(child.stderr, /recover/i);
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(songDir, 'library.json'), 'utf8')), disk);
      assert.deepEqual(fs.readFileSync(path.join(songDir, 'operation.json')), journalBytes);
      assert.deepEqual(fs.readFileSync(path.join(history, 'index.json')), indexBytes);
      for (const name of [...oldNames, newName]) assert.ok(fs.existsSync(path.join(history, name)));
    } else {
      assert.equal(child.status, 0, child.stderr);
      const rolledBack = phase === 'prepared' || phase === 'prepared-original';
      assert.deepEqual(JSON.parse(child.stdout), rolledBack ? previous : next);
      assert.equal(fs.existsSync(path.join(songDir, 'operation.json')), false);
      const savedIndex = JSON.parse(fs.readFileSync(path.join(history, 'index.json'), 'utf8'));
      assert.deepEqual(savedIndex.backups, rolledBack ? oldNames : [newName, oldNames[0], oldNames[1]]);
    }
    assert.equal(fs.readFileSync(sentinel, 'utf8'), 'unchanged');
  }
});
