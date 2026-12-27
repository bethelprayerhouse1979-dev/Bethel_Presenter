const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseWebsiteSnapshot, websiteSlides, mergeWebsiteSnapshot } = require('../dist-electron/shared/songTransfer.js');

const song = (version = 1, title = 'Sample') => ({
  id: 'song-1', version, revision: null, title, titleTamil: null, author: null, copyright: null,
  reviewStatus: 'unverified', warnings: [], sections: [{ kind: 'verse', label: 'Verse 1', text: 'First\r\nline\r\n \r\nSecond' }],
});
const snapshot = (songs) => ({
  format: 'bethel-presenter-songs', version: 1, intent: 'website-full-snapshot',
  libraryId: 'library-1', snapshotId: 'snapshot-1', exportedAt: '2026-12-24T00:00:00.000Z',
  songCount: songs.length, songs,
});

test('preserves website sections while deriving slides and original offsets', () => {
  const input = parseWebsiteSnapshot(snapshot([song()]));
  const section = input.songs[0].sections[0];
  const slides = websiteSlides(input.songs[0].sections);
  assert.deepEqual(slides.map((slide) => slide.text), ['First\r\nline', 'Second']);
  assert.deepEqual(slides.map((slide) => section.text.slice(slide.start, slide.end)), slides.map((slide) => slide.text));
  assert.equal(section.text, 'First\r\nline\r\n \r\nSecond');
  assert.deepEqual(slides.map((slide) => slide.label), ['Verse 1', 'Verse 1']);
  const indented = websiteSlides([{ kind: 'verse', label: null, text: 'First\n\n  Indented' }]);
  assert.equal(indented[1].text, '  Indented');
  assert.equal(websiteSlides([{ kind: 'verse', label: null, text: 'First\r\nSecond' }]).length, 1);
});

test('rejects duplicate IDs, unknown fields and mismatched counts', () => {
  assert.throws(() => parseWebsiteSnapshot(snapshot([song(), song()])), /duplicate/i);
  assert.throws(() => parseWebsiteSnapshot({ ...snapshot([song()]), extra: true }), /unsupported fields/i);
  assert.throws(() => parseWebsiteSnapshot({ ...snapshot([song()]), songCount: 2 }), /invalid/i);
});

test('reports newer snapshot versions without weakening strict v1 validation', () => {
  const future = { ...snapshot([song()]), version: 2, futureField: true };
  assert.throws(() => parseWebsiteSnapshot(future), /version 2.*not supported/i);
  assert.equal(future.songs[0].title, 'Sample');
  assert.throws(() => parseWebsiteSnapshot({ ...snapshot([song()]), extra: true }), /unsupported fields/i);
});

test('merge retains local edits and missing records, and reports stale or inconsistent versions', () => {
  const base = parseWebsiteSnapshot(snapshot([song()])).songs[0];
  const original = [
    { libraryId: 'library-1', base, localOverride: { title: 'Local', slides: [] }, incoming: null, hidden: true },
    { libraryId: 'library-1', base: { ...base, id: 'missing' }, localOverride: null, incoming: null, hidden: false },
  ];
  const merged = mergeWebsiteSnapshot(original, parseWebsiteSnapshot(snapshot([song(2, 'Updated')])));
  assert.equal(merged.conflicts, 1);
  assert.equal(merged.entries.length, 2);
  assert.equal(merged.entries[0].base.title, 'Sample');
  assert.equal(merged.entries[0].localOverride.title, 'Local');
  assert.equal(merged.entries[0].incoming.title, 'Updated');
  assert.equal(merged.entries[0].hidden, true);
  assert.equal(original[0].incoming, null);
  assert.equal(mergeWebsiteSnapshot(merged.entries, parseWebsiteSnapshot(snapshot([song()]))).skipped[0].reason, 'older');
  assert.equal(mergeWebsiteSnapshot(merged.entries, parseWebsiteSnapshot(snapshot([song(2, 'Different')]))).skipped[0].reason, 'inconsistent');
});

test('evaluates a synthetic 10000-song snapshot and merge', (t) => {
  const count = 10_000;
  const fixture = Array.from({ length: count }, (_, index) => ({
    ...song(1, `Synthetic song ${index}`),
    id: `synthetic-${index}`,
    sections: Array.from({ length: 6 }, (_, section) => ({
      kind: section === 3 ? 'chorus' : 'verse',
      label: `Section ${section + 1}`,
      text: `Fictional test ${index}-${section}\nசோதனை வரி ஒன்று\nசோதனை வரி இரண்டு\nAnother fictional line`,
    })),
  }));
  const encoded = JSON.stringify(snapshot(fixture));
  const started = performance.now();
  const parsed = parseWebsiteSnapshot(JSON.parse(encoded));
  const parseMs = performance.now() - started;
  const entries = parsed.songs.map((base, index) => ({
    libraryId: 'library-1', base,
    localOverride: index % 100 === 0 ? { title: `Local edit ${index}`, slides: [] } : null,
    incoming: null, hidden: index % 100 === 0,
  }));
  const updated = parsed.songs.slice(0, -50).map((item, index) =>
    index % 10 === 0 ? { ...item, version: 2 } : item);
  const mergeStarted = performance.now();
  const merged = mergeWebsiteSnapshot(entries, snapshot(updated));
  const mergeMs = performance.now() - mergeStarted;
  assert.equal(merged.entries.length, count);
  assert.equal(merged.conflicts, 100);
  assert.equal(merged.updated, 895);
  assert.equal(merged.entries[0].base.version, 1);
  assert.equal(merged.entries[0].incoming.version, 2);
  assert.equal(merged.entries[0].hidden, true);
  assert.equal(merged.entries[count - 1].base.id, `synthetic-${count - 1}`);
  t.diagnostic(`Snapshot UTF-8 bytes: ${Buffer.byteLength(encoded)}; parse: ${parseMs.toFixed(0)} ms; merge: ${mergeMs.toFixed(0)} ms; process RSS: ${process.memoryUsage().rss} bytes.`);
});

test('evaluates one large synthetic website song without truncation', (t) => {
  const text = 'ச'.repeat(20_000);
  const large = {
    ...song(),
    sections: Array.from({ length: 100 }, (_, index) => ({ kind: 'verse', label: `Section ${index + 1}`, text })),
  };
  const encoded = JSON.stringify(snapshot([large]));
  const started = performance.now();
  const parsed = parseWebsiteSnapshot(JSON.parse(encoded));
  const slides = websiteSlides(parsed.songs[0].sections);
  assert.equal(parsed.songs[0].sections.length, 100);
  assert.equal(parsed.songs[0].sections[99].text.length, 20_000);
  assert.equal(slides.length, 100);
  assert.equal(slides[99].text, text);
  t.diagnostic(`Snapshot UTF-8 bytes: ${Buffer.byteLength(encoded)}; parse and slide mapping: ${(performance.now() - started).toFixed(0)} ms; process RSS: ${process.memoryUsage().rss} bytes.`);
});
