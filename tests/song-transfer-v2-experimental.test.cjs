'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

if (!process.env.PRESENTER_V2_TEST_BUILD) throw new Error('Set PRESENTER_V2_TEST_BUILD to the isolated TypeScript output directory.');
const v2 = require(path.join(process.env.PRESENTER_V2_TEST_BUILD, 'shared', 'songTransferV2.js'));
const { parseSongLibrary, songContent, songLiveError } = require(path.join(process.env.PRESENTER_V2_TEST_BUILD, 'shared', 'songs.js'));
const { websiteSlides } = require(path.join(process.env.PRESENTER_V2_TEST_BUILD, 'shared', 'songTransfer.js'));
const id = '123e4567-e89b-12d3-a456-426614174000';
const otherId = '223e4567-e89b-12d3-a456-426614174000';
const base = () => ({
  id, version: 5, revision: null, title: 'Original website', titleTamil: null, author: null, copyright: null,
  reviewStatus: 'unverified', warnings: [], sections: [{ kind: 'verse', label: 'Verse 1', text: 'Original\n\nSecond' }],
});
const song2 = (overrides = {}) => ({
  ...base(), status: 'needs_review', lastRestoreEpoch: 0, restoreProvenance: null, ...overrides,
});
const snapshot = (songs) => JSON.stringify({
  format: 'bethel-presenter-songs', version: 2, intent: 'website-full-snapshot',
  libraryId: 'website-library', snapshotId: 'snapshot-1', exportedAt: '2026-12-24T00:00:00.000Z',
  songCount: songs.length, songs,
});
const library = (withLocal = false, conflict = false) => ({
  version: 1, generation: 7, schedule: ['presenter-song'],
  songs: [{
    id: 'presenter-song', origin: 'website',
    local: withLocal ? { title: 'Local edit', titleTamil: null, author: null, copyright: null,
      slides: [{ kind: 'verse', label: 'Verse 1', text: 'Local line' }] } : null,
    website: { libraryId: 'website-library', base: base(),
      incoming: conflict ? { ...base(), version: 6, title: 'Existing conflict' } : null },
    hidden: false, acknowledged: true, reviewed: false,
    issues: withLocal ? [{ id: 'flag', label: 'Verse 1', slide: 0, line: 0, text: 'Local line',
      note: 'Keep this note', stale: false, checked: false }] : [],
  }, {
    id: 'hidden-song', origin: 'website', local: null, hidden: true, acknowledged: false, reviewed: false, issues: [],
    website: { libraryId: 'website-library', base: { ...base(), id: otherId }, incoming: null },
  }],
});
const migrated = (withLocal = false, conflict = false) => v2.migrateExperimentalV1(library(withLocal, conflict), true);
const preview = (value, song) => v2.previewExperimentalMerge(value, snapshot([song]), () => 'new-id');

test('v1 website song Live limit preserves the website base, local edits, flags and schedule', () => {
  const source = library();
  source.songs[0].website.base.sections = [{
    kind: 'verse', label: 'Verse 1', text: Array(1001).fill('Fictional line').join('\n\n'),
  }];
  const original = structuredClone(source);
  const checked = parseSongLibrary(source);
  const count = songContent(checked.songs[0]).slides.length;
  assert.equal(count, 1001);
  assert.match(songLiveError(count), /1001 slides.*at most 1,000/i);
  assert.equal(songLiveError(1000), null);
  assert.match(songLiveError(0), /no displayable slides/i);
  assert.deepEqual(checked, original);

  const edited = structuredClone(checked);
  edited.songs[0].local = { title: 'Short local version', titleTamil: null, author: null, copyright: null,
    slides: [{ kind: 'verse', label: 'Verse 1', text: 'Local line' }] };
  edited.songs[0].issues = [{ id: 'flag', label: 'Verse 1', slide: 0, line: 0, text: 'Local line',
    note: 'Retained note', stale: false, checked: false }];
  const saved = parseSongLibrary(JSON.parse(JSON.stringify(edited)));
  assert.equal(songLiveError(songContent(saved.songs[0]).slides.length), null);
  assert.deepEqual(saved.songs[0].website.base, original.songs[0].website.base);
  assert.deepEqual(saved.songs[0].issues, edited.songs[0].issues);
  assert.deepEqual(saved.schedule, original.schedule);
  assert.equal(saved.songs[1].hidden, true);
});

test('strict candidate v2 parsing preserves sections and rejects unsupported input', () => {
  const parsed = v2.parseExperimentalSnapshotV2(snapshot([song2({ warnings: [{ code: 'needs_attention' }] })]));
  assert.equal(parsed.songs[0].status, 'needs_review');
  assert.equal(parsed.songs[0].sections[0].text, 'Original\n\nSecond');
  assert.equal(parsed.songs[0].sections[0].label, 'Verse 1');
  for (const invalid of [
    song2({ id: id.toUpperCase() }), song2({ status: 'retired' }),
    song2({ warnings: [{ code: 'private_detail' }] }), song2({ lastRestoreEpoch: null }),
    song2({ restoreProvenance: { source: 'unknown' } }), song2({ title: 'x'.repeat(4097) }),
    song2({ sections: [{ kind: 'verse', label: 'x'.repeat(513), text: 'Verse' }] }),
    song2({ sections: Array.from({ length: 101 }, () => ({ kind: 'verse', label: null, text: 'Verse' })) }),
    song2({ sections: [{ kind: 'verse', label: null, text: 'x'.repeat(20001) }] }),
    song2({ author: 'x'.repeat(4097) }), song2({ copyright: 'x'.repeat(4097) }),
    song2({ title: 'x\u0000y' }),
    song2({ extra: true }),
  ]) assert.throws(() => v2.parseExperimentalSnapshotV2(snapshot([invalid])));
  for (const suffix of ['\n', '\r', '\r\n', '\u2028', '\u2029']) {
    assert.throws(() => v2.parseExperimentalSnapshotV2(snapshot([song2({ id: id + suffix })])), /identity/i);
  }
  assert.throws(() => v2.parseExperimentalSnapshotV2(snapshot([song2(), song2()])), /unique and sorted/i);
  assert.throws(() => v2.parseExperimentalSnapshotV2(snapshot([song2()]).replace('"version":2', '"version":2,"version":2')), /duplicate/i);
  assert.throws(() => v2.parseExperimentalSnapshotV2(' '.repeat(64 * 1024 * 1024 + 1)), /64 MiB/);
  const manySlides = song2({ sections: Array.from({ length: 100 }, () =>
    ({ kind: 'verse', label: null, text: Array(11).fill('x').join('\n\n') })) });
  assert.throws(() => v2.parseExperimentalSnapshotV2(snapshot([manySlides])), /1100 slides.*at most 1,000/i);
  assert.throws(() => v2.parseExperimentalSnapshotV2(snapshot([song2({ sections: [] })])), /sections/i);
  assert.throws(() => v2.parseExperimentalSnapshotV2(snapshot([song2({
    sections: [{ kind: 'verse', label: null, text: ' \r\n \r\n ' }],
  })])), /section text/i);
});

test('website-compatible field bounds preserve UTF-16 content and blank-line section boundaries', () => {
  const sections = [
    { kind: 'pre-chorus', label: 'Lead', text: '\r\n \nFirst\r\nline\r \t\rSecond\n\n\n  \nThird\n\n' },
    { kind: 'bridge', label: null, text: '\n \nBridge' },
    { kind: 'unclassified', label: 'End', text: 'Final' },
  ];
  const input = song2({ title: '\u{1f600}'.repeat(2048), titleTamil: 't'.repeat(4096),
    author: 'a'.repeat(4096), copyright: 'c'.repeat(4096),
    sections: [...sections.map((section) => ({ ...section })), ...Array.from({ length: 97 }, (_, index) => ({
      kind: 'other', label: `Section ${index + 4}`, text: 'y'.repeat(20_000),
    }))] });
  input.sections[0].label = 'L'.repeat(512);
  input.sections[0].text = 'x'.repeat(20_000);
  const parsed = v2.parseExperimentalSnapshotV2(snapshot([input])).songs[0];
  assert.deepEqual(parsed, input);
  const emptyLibrary = v2.migrateExperimentalV1({ version: 1, generation: 0, songs: [], schedule: [] }, true);
  const stored = preview(emptyLibrary, input).library.songs[0].website.base.song;
  assert.deepEqual(stored, input, 'experimental storage round-trip must preserve every accepted source field');
  assert.deepEqual(v2.parseExperimentalLibraryJson(v2.encodeExperimentalLibrary(
    preview(emptyLibrary, input).library)).songs[0].website.base.song, input);
  const whitespaceTitle = song2({ title: `${' '.repeat(1001)}Visible title` });
  assert.equal(preview(emptyLibrary, whitespaceTitle).library.songs[0].website.base.song.title, whitespaceTitle.title);
  const slideSong = v2.parseExperimentalSnapshotV2(snapshot([song2({ sections })])).songs[0];
  const slides = websiteSlides(slideSong.sections);
  assert.deepEqual(slides.map(({ sectionIndex, kind, label, text }) => ({ sectionIndex, kind, label, text })), [
    { sectionIndex: 0, kind: 'pre-chorus', label: 'Lead', text: 'First\r\nline' },
    { sectionIndex: 0, kind: 'pre-chorus', label: 'Lead', text: 'Second' },
    { sectionIndex: 0, kind: 'pre-chorus', label: 'Lead', text: 'Third' },
    { sectionIndex: 1, kind: 'bridge', label: null, text: 'Bridge' },
    { sectionIndex: 2, kind: 'unclassified', label: 'End', text: 'Final' },
  ]);
  for (const slide of slides) assert.equal(slideSong.sections[slide.sectionIndex].text.slice(slide.start, slide.end), slide.text);
  for (const changed of [
    { title: '\u{1f600}'.repeat(2049) }, { titleTamil: 't'.repeat(4097) },
    { author: 'a'.repeat(4097) }, { copyright: 'c'.repeat(4097) },
  ]) assert.throws(() => v2.parseExperimentalSnapshotV2(snapshot([{ ...input, ...changed }])));
  const kinds = ['verse', 'chorus', 'pre-chorus', 'bridge', 'other', 'unclassified'];
  const allKinds = kinds.map((kind) => ({ kind, label: null, text: kind }));
  assert.deepEqual(v2.parseExperimentalSnapshotV2(snapshot([song2({ sections: allKinds })])).songs[0].sections, allKinds);
});

test('migration and experimental backups preserve v1 data and reject older readers', () => {
  const original = library(true, true);
  const before = structuredClone(original);
  assert.throws(() => v2.migrateExperimentalV1(original, false), /journal/i);
  const converted = v2.migrateExperimentalV1(original, true);
  assert.deepEqual(original, before);
  assert.deepEqual(converted.schedule, before.schedule);
  assert.deepEqual(converted.songs[0].local, before.songs[0].local);
  assert.deepEqual(converted.songs[0].issues, before.songs[0].issues);
  assert.equal(converted.songs[0].acknowledged, true);
  assert.equal(converted.songs[1].hidden, true);
  assert.deepEqual(converted.songs[0].website.base.song, before.songs[0].website.base);
  assert.deepEqual(converted.songs[0].website.incoming.song, before.songs[0].website.incoming);
  assert.deepEqual(v2.parseExperimentalLibraryJson(v2.encodeExperimentalLibrary(converted)), converted);
  assert.throws(() => parseSongLibrary(converted), /version 2.*not supported/i);
  const oldBackup = JSON.stringify({ format: 'bethel-presenter-song-backup', version: 1,
    intent: 'presenter-song-backup', createdAt: '2026-12-24T00:00:00.000Z', library: original });
  assert.deepEqual(v2.parseExperimentalBackup(oldBackup).library, converted);
  const newBackup = v2.encodeExperimentalBackup(converted, '2026-12-24T00:00:00.000Z');
  assert.deepEqual(v2.parseExperimentalBackup(newBackup).library, converted);
  assert.equal(JSON.parse(newBackup).version, 2);
  assert.throws(() => v2.parseExperimentalBackup(newBackup.replace('"version":2', '"version":3')), /unsupported/i);
});

test('manual coordination does not require independent restore authority; preview never authorizes application', () => {
  const source = migrated();
  const original = structuredClone(source);
  assert.equal(preview(source, song2()).applyAllowed, false);
  assert.equal(preview(source, song2({ lastRestoreEpoch: 4 })).applyAllowed, false);
  assert.deepEqual(source, original);
});

test('v1 bases stage the first v2 candidate even if it is older and no local override exists', () => {
  const source = migrated();
  const result = preview(source, song2({ version: 2, title: 'Restored website' }));
  const web = result.library.songs[0].website;
  assert.equal(web.reviewReason, 'unknown-base-epoch');
  assert.equal(web.decision, 'pending');
  assert.equal(web.base.song.title, 'Original website');
  assert.equal(web.incoming.song.title, 'Restored website');
  assert.deepEqual(result.library.schedule, source.schedule);
  assert.equal(result.library.songs[1].hidden, true);
  assert.deepEqual(source, migrated());
});

test('new songs are added without deleting absent songs, schedule or hidden state', () => {
  const source = migrated();
  const newSong = song2({ id: '00000000-0000-0000-0000-000000000001', title: 'New fictional song' });
  const result = preview(source, newSong);
  assert.equal(result.added, 1);
  assert.equal(result.library.songs.length, 3);
  assert.deepEqual(result.library.songs.slice(0, 2), source.songs);
  assert.deepEqual(result.library.schedule, source.schedule);
  assert.equal(result.library.songs[1].hidden, true);
  assert.equal(result.library.songs[2].website.base.song.title, 'New fictional song');
});

test('a same-epoch update without a local override updates the base only after v1 review', () => {
  const first = preview(migrated(), song2());
  const accepted = v2.useExperimentalIncoming(first.library, 'presenter-song', first.library.songs[0]);
  const updated = preview(accepted, song2({ version: 6, title: 'Normal update' }));
  assert.equal(updated.library.songs[0].website.base.song.title, 'Normal update');
  assert.equal(updated.library.songs[0].website.incoming, null);
  assert.equal(updated.library.songs[0].acknowledged, false);
  assert.equal(updated.applyAllowed, false);
});

test('detectable website version or epoch changes stage manual review without claiming rollback detection', () => {
  const first = preview(migrated(), song2());
  const accepted = v2.useExperimentalIncoming(first.library, 'presenter-song', first.library.songs[0]);
  const result = preview(accepted, song2({
    version: 2, lastRestoreEpoch: 0, title: 'Manually coordinated website candidate',
    sections: [{ kind: 'verse', label: 'Restored', text: 'Older text' }],
  }));
  const song = result.library.songs[0];
  assert.equal(song.local, null);
  assert.equal(song.website.reviewReason, 'manual-coordination');
  assert.equal(song.website.decision, 'pending');
  assert.deepEqual(song.website.base.song.sections, accepted.songs[0].website.base.song.sections);
  assert.equal(song.website.incoming.song.sections[0].text, 'Older text');
  assert.equal(preview(accepted, song2({ version: 6, lastRestoreEpoch: 1 })).library.songs[0].website.reviewReason,
    'manual-coordination');
});

test('manual-coordination review persists across later edits and explicit decisions preserve local content', () => {
  const first = preview(migrated(true), song2({ version: 5 }));
  let state = v2.useExperimentalIncoming(first.library, 'presenter-song', first.library.songs[0]);
  assert.equal(state.songs[0].local.title, 'Local edit');
  const restored = preview(state, song2({ version: 2, lastRestoreEpoch: 0, title: 'Manually coordinated' }));
  assert.equal(restored.library.songs[0].website.reviewReason, 'manual-coordination');
  assert.equal(restored.library.songs[0].website.base.song.title, 'Original website');
  state = preview(restored.library, song2({ version: 3, lastRestoreEpoch: 0, title: 'Later edit' })).library;
  assert.equal(state.songs[0].website.reviewReason, 'manual-coordination');
  assert.equal(state.songs[0].website.decision, 'pending');
  assert.equal(state.songs[0].issues[0].note, 'Keep this note');
  assert.equal(state.songs[0].issues[0].stale, true);
  state = v2.keepExperimentalCurrent(state, 'presenter-song', state.songs[0]);
  assert.equal(state.songs[0].website.decision, 'keep-current');
  assert.equal(state.songs[0].website.base.song.title, 'Original website');
  assert.equal(state.songs[0].website.incoming.song.title, 'Later edit');
  state = preview(state, song2({ version: 4, lastRestoreEpoch: 0, title: 'Newer edit' })).library;
  assert.equal(state.songs[0].website.decision, 'pending');
  state = v2.useExperimentalIncoming(state, 'presenter-song', state.songs[0]);
  assert.equal(state.songs[0].website.base.song.title, 'Newer edit');
  assert.equal(state.songs[0].website.incoming, null);
  assert.equal(state.songs[0].local.title, 'Local edit');
});

test('existing conflicts, ambiguous identities and inconsistent revisions block without mutation', () => {
  const conflict = migrated(true, true);
  const unchanged = structuredClone(conflict);
  assert.throws(() => preview(conflict, song2({ version: 7 })), /existing v1 conflict/i);
  assert.deepEqual(conflict, unchanged);
  const alias = library();
  alias.songs[0].website.base.id = id.toUpperCase();
  assert.throws(() => preview(v2.migrateExperimentalV1(alias, true), song2()), /ambiguous legacy/i);
  const first = preview(migrated(), song2());
  const accepted = v2.useExperimentalIncoming(first.library, 'presenter-song', first.library.songs[0]);
  assert.throws(() => preview(accepted, song2({ title: 'Changed without version bump' })), /inconsistent/i);
  const lower = preview(accepted, song2({ version: 4 }));
  assert.equal(lower.library.songs[0].website.reviewReason, 'manual-coordination');
});

test('review decisions reject stale candidates or local changes without altering the library', () => {
  const first = preview(migrated(true), song2());
  const reviewed = structuredClone(first.library.songs[0]);
  const changedCandidate = preview(first.library, song2({ version: 6, title: 'Later update' })).library;
  const changedLocal = structuredClone(first.library);
  changedLocal.songs[0].local.title = 'New local edit';
  changedLocal.songs[0].issues[0].note = 'Updated local note';
  for (const changed of [changedCandidate, changedLocal]) {
    const before = structuredClone(changed);
    for (const decide of [v2.keepExperimentalCurrent, v2.useExperimentalIncoming]) {
      assert.throws(() => decide(changed, 'presenter-song', reviewed), /changed.*review/i);
      assert.deepEqual(changed, before);
    }
  }
  assert.throws(() => v2.useExperimentalIncoming(first.library, 'presenter-song'), /review/i);
  const independent = structuredClone(first.library);
  independent.schedule = [];
  const accepted = v2.useExperimentalIncoming(independent, 'presenter-song', reviewed);
  assert.deepEqual(accepted.schedule, independent.schedule);
  assert.deepEqual(accepted.songs[0].local, reviewed.local);
  assert.deepEqual(accepted.songs[0].issues, reviewed.issues);
  assert.equal(accepted.songs[1].hidden, true);
});
