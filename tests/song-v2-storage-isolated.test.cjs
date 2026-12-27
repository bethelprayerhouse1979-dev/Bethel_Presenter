'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

if (!process.env.PRESENTER_V2_TEST_BUILD) throw new Error('Set PRESENTER_V2_TEST_BUILD to the isolated TypeScript output directory.');
const build = process.env.PRESENTER_V2_TEST_BUILD;
const v2 = require(path.join(build, 'shared', 'songTransferV2.js'));
const reader = path.join(__dirname, 'song-profile-reader.cjs');

function openProfile(profile, backup = '') {
  return spawnSync(process.execPath, [reader], {
    encoding: 'utf8',
    env: { ...process.env, FICTIONAL_PROFILE: profile, FICTIONAL_BACKUP: backup,
      SONGS_MODULE: path.join(build, 'electron', 'songs.cjs') },
  });
}

test('fictional v2 files round-trip after v1 recovery and older production readers fail closed', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'presenter-v2-storage-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const profile = path.join(root, 'profile');
  const songs = path.join(profile, 'songs');
  const history = path.join(songs, 'history');
  fs.mkdirSync(history, { recursive: true });
  const libraryFile = path.join(songs, 'library.json');
  const journalFile = path.join(songs, 'operation.json');
  const liveSentinel = path.join(profile, 'fictional-live-sentinel');
  fs.writeFileSync(liveSentinel, 'unchanged');
  const base = {
    id: '123e4567-e89b-12d3-a456-426614174000', version: 5, revision: null, title: 'Website',
    titleTamil: null, author: null, copyright: null, reviewStatus: 'unverified', warnings: [],
    sections: [{ kind: 'verse', label: 'Verse 1', text: 'First\n\nSecond' }],
  };
  const previous = {
    version: 1, generation: 1, schedule: ['song'],
    songs: [{
      id: 'song', origin: 'website', hidden: false, acknowledged: true, reviewed: false,
      local: { title: 'Local edit', titleTamil: null, author: null, copyright: null,
        slides: [{ kind: 'verse', label: 'Verse 1', text: 'Local text' }] },
      website: { libraryId: 'fictional-library', base, incoming: { ...base, version: 6, title: 'Conflict' } },
      issues: [{ id: 'flag', label: 'Verse 1', slide: 0, line: 0, text: 'Local text',
        note: 'Private local note', stale: false, checked: false }],
    }, {
      id: 'hidden', origin: 'website', hidden: true, acknowledged: false, reviewed: false, local: null, issues: [],
      website: { libraryId: 'fictional-library',
        base: { ...base, id: '223e4567-e89b-12d3-a456-426614174000' }, incoming: null },
    }],
  };
  const target = structuredClone(previous);
  target.generation = 2;
  target.songs[0].local.title = 'Interrupted change';
  const index = { version: 1, imports: [], backups: [] };
  const v1Journal = { version: 1, phase: 'prepared', previous, targetGeneration: 2,
    oldIndex: index, additions: { imports: null, backups: null } };
  fs.writeFileSync(libraryFile, JSON.stringify(target));
  fs.writeFileSync(journalFile, JSON.stringify(v1Journal));
  fs.writeFileSync(path.join(history, 'index.json'), JSON.stringify(index));

  assert.throws(() => v2.migrateExperimentalV1(previous, false), /journal/i);
  const recovered = openProfile(profile);
  assert.equal(recovered.status, 0, recovered.stderr);
  assert.deepEqual(JSON.parse(recovered.stdout), previous);
  assert.equal(fs.existsSync(journalFile), false);
  const converted = v2.migrateExperimentalV1(JSON.parse(fs.readFileSync(libraryFile, 'utf8')), true);
  assert.deepEqual(converted.songs[0].website.incoming.song, previous.songs[0].website.incoming);
  assert.equal(converted.songs[0].website.reviewReason, 'existing-conflict');

  // This is fictional persisted review state, not an authorized website merge.
  converted.songs[0].website.incoming = { formatVersion: 2, song: {
    ...base, version: 2, title: 'Fictional restored candidate', status: 'conflict',
    lastRestoreEpoch: 1, restoreProvenance: null,
  } };
  converted.songs[0].website.reviewReason = 'unknown-base-epoch';
  const rawLibrary = v2.encodeExperimentalLibrary(converted);
  const rawBackup = v2.encodeExperimentalBackup(converted, '2026-12-24T00:00:00.000Z');
  const backupFile = path.join(root, 'fictional-backup.json');
  fs.writeFileSync(backupFile, rawBackup, 'utf8');
  const restored = v2.parseExperimentalBackup(fs.readFileSync(backupFile, 'utf8'));
  assert.equal(restored.sourceVersion, 2);
  assert.deepEqual(restored.library, converted);
  assert.deepEqual(restored.library.songs[0].local, previous.songs[0].local);
  assert.deepEqual(restored.library.songs[0].issues, previous.songs[0].issues);
  assert.deepEqual(restored.library.songs[0].website.base.song, base);
  assert.equal(restored.library.songs[0].website.decision, 'pending');
  assert.equal(restored.library.songs[1].hidden, true);
  assert.deepEqual(restored.library.schedule, previous.schedule);
  fs.writeFileSync(libraryFile, v2.encodeExperimentalLibrary(restored.library), 'utf8');
  assert.deepEqual(v2.parseExperimentalLibraryJson(fs.readFileSync(libraryFile, 'utf8')), converted);
  assert.deepEqual(fs.readFileSync(libraryFile, 'utf8'), rawLibrary);

  const legacyLibrary = openProfile(profile);
  assert.equal(legacyLibrary.status, 1, legacyLibrary.stderr);
  assert.match(legacyLibrary.stderr, /version 2.*not supported/i);
  assert.equal(fs.readFileSync(libraryFile, 'utf8'), rawLibrary);

  fs.writeFileSync(libraryFile, JSON.stringify(previous));
  const legacyBackup = openProfile(profile, backupFile);
  assert.equal(legacyBackup.status, 1, legacyBackup.stderr);
  assert.match(legacyBackup.stderr, /backup version 2.*not supported/i);
  assert.deepEqual(JSON.parse(fs.readFileSync(libraryFile, 'utf8')), previous);
  assert.equal(fs.readFileSync(backupFile, 'utf8'), rawBackup);

  const badFile = path.join(root, 'invalid-backup.json');
  for (const bad of [rawBackup.slice(0, -1), rawBackup.replace('"version":2', '"version":3'),
    rawBackup.replace('"restoreProvenance":null', '"restoreProvenance":{"source":"unknown"}')]) {
    fs.writeFileSync(badFile, bad, 'utf8');
    assert.throws(() => v2.parseExperimentalBackup(fs.readFileSync(badFile, 'utf8')));
    assert.deepEqual(JSON.parse(fs.readFileSync(libraryFile, 'utf8')), previous);
  }

  // Hypothetical interrupted migrations; no v2 journal protocol is implemented.
  for (const phase of ['prepared', 'committed']) {
    const futureJournal = JSON.stringify({ ...v1Journal, version: 2, phase });
    fs.writeFileSync(journalFile, futureJournal);
    const future = openProfile(profile);
    assert.equal(future.status, 1, future.stderr);
    assert.match(future.stderr, /journal version 2.*not supported/i);
    assert.equal(fs.readFileSync(journalFile, 'utf8'), futureJournal);
    assert.deepEqual(JSON.parse(fs.readFileSync(libraryFile, 'utf8')), previous);
  }
  fs.writeFileSync(journalFile, JSON.stringify(v1Journal));
  fs.writeFileSync(libraryFile, rawLibrary);
  const mixed = openProfile(profile);
  assert.equal(mixed.status, 1, mixed.stderr);
  assert.match(mixed.stderr, /version 2.*not supported/i);
  assert.equal(fs.readFileSync(libraryFile, 'utf8'), rawLibrary);
  assert.deepEqual(JSON.parse(fs.readFileSync(journalFile, 'utf8')), v1Journal);
  assert.equal(fs.readFileSync(liveSentinel, 'utf8'), 'unchanged');
});
