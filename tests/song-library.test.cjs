const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseSongLibrary, songContent } = require('../dist-electron/shared/songs.js');

const local = () => ({
  id: 'local-1', origin: 'local', hidden: false, website: null, acknowledged: false, reviewed: false, issues: [],
  local: { title: 'Example', titleTamil: null, author: null, copyright: null,
    slides: [{ kind: 'Verse', label: 'Verse 1', text: 'First line\nSecond line' }] },
});
const library = (song) => ({ version: 1, generation: 1, songs: [song], schedule: [song.id] });

test('preserves local content and song schedule', () => {
  const parsed = parseSongLibrary(library(local()));
  assert.equal(songContent(parsed.songs[0]).slides[0].text, 'First line\nSecond line');
  assert.deepEqual(parsed.schedule, ['local-1']);
});

test('rejects duplicate or missing schedule entries', () => {
  const input = library(local());
  assert.throws(() => parseSongLibrary({ ...input, schedule: ['local-1', 'local-1'] }), /schedule/i);
  assert.throws(() => parseSongLibrary({ ...input, schedule: ['missing'] }), /schedule/i);
});

test('version 3 preserves saved references, including missing songs, and rejects duplicate names and IDs', () => {
  const input = { ...library(local()), version: 3, savedSchedules: [
    { name: 'Sunday morning', songs: [{ id: 'local-1', title: 'Example' }, { id: 'missing', title: 'Former song' }] },
  ] };
  assert.deepEqual(parseSongLibrary(input).savedSchedules, input.savedSchedules);
  assert.throws(() => parseSongLibrary({ ...input, savedSchedules: [...input.savedSchedules, { name: 'sunday morning', songs: [] }] }), /duplicate/i);
  assert.throws(() => parseSongLibrary({ ...input, savedSchedules: [{ name: 'Sunday', songs: [
    { id: 'local-1', title: 'Example' }, { id: 'local-1', title: 'Example' },
  ] }] }), /duplicate/i);
  assert.throws(() => parseSongLibrary({ ...input, version: 1 }), /unsupported fields/i);
});

test('rejects a newer library version without changing songs or schedule', () => {
  const future = { ...library(local()), version: 2, futureField: true };
  assert.throws(() => parseSongLibrary(future), /version 2.*not supported/i);
  assert.equal(future.songs[0].local.title, 'Example');
  assert.deepEqual(future.schedule, ['local-1']);
});

test('does not silently attach an issue to a different lyric after an edit', () => {
  const song = local();
  song.issues = [{ id: 'issue-1', label: 'Verse 1', slide: 0, line: 1, text: 'Earlier line', note: '', stale: false, checked: false }];
  assert.throws(() => parseSongLibrary(library(song)), /location/i);
  song.issues[0].stale = true;
  assert.equal(parseSongLibrary(library(song)).songs[0].issues[0].text, 'Earlier line');
});
