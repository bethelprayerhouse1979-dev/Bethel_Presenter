'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { checkFixture } = require('./song-transfer-v2-file-check.cjs');

if (!process.env.PRESENTER_V2_TEST_BUILD) throw new Error('Set PRESENTER_V2_TEST_BUILD to the isolated TypeScript output directory.');
const { parseExperimentalSnapshotV2, migrateExperimentalV1, previewExperimentalMerge } =
  require(path.join(process.env.PRESENTER_V2_TEST_BUILD, 'shared', 'songTransferV2.js'));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const ids = [
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002',
  '00000000-0000-0000-0000-000000000003',
];

// Independently reproduces the website test's provisional source-to-fixture mapping.
function websiteShapedSongs() {
  return ids.map((id, index) => {
    const source = {
      id, version: 1, revision: null, title: `Fictional ${index + 1}`,
      titleTamil: null, author: null, copyright: null,
      status: ['published', 'needs_review', 'conflict'][index], reviewStatus: 'unverified',
      hasWarning: index === 1,
      sections: index === 0
        ? Array.from({ length: 100 }, (_, i) => ({ kind: 'verse', label: `Verse ${i + 1}`, text: '\u0b95'.repeat(20_000) }))
        : [{ kind: 'verse', label: 'Verse 1', text: '\u0b9a\u0bcb\u0ba4\u0ba9\u0bc8\r\nline\n\nSecond' }],
    };
    const { hasWarning, ...song } = source;
    return { ...song, warnings: hasWarning ? [{ code: 'needs_attention' }] : [],
      lastRestoreEpoch: 0, restoreProvenance: null };
  });
}

function writeWebsiteShapedFixture(dir, songs) {
  fs.mkdirSync(dir);
  const chunksDir = path.join(dir, 'chunks');
  fs.mkdirSync(chunksDir);
  const payload = {
    format: 'bethel-presenter-songs', version: 2, intent: 'website-full-snapshot',
    libraryId: 'fictional-library', snapshotId: 'fictional-website-snapshot',
    exportedAt: '2026-12-24T00:00:00.000Z', songCount: songs.length, songs,
  };
  const bytes = Buffer.from(JSON.stringify(payload), 'utf8');
  const chunkBytes = Array.from({ length: 112 }, (_, index) => 65536 + index).find((size) =>
    Array.from({ length: Math.floor((bytes.length - 1) / size) }, (_, index) => bytes[(index + 1) * size])
      .some((byte) => (byte & 0xc0) === 0x80)) || 65536;
  const count = Buffer.alloc(8);
  count.writeBigUInt64BE(BigInt(songs.length));
  const eligible = createHash('sha256').update('bethel-presenter-eligible-song-ids-v1', 'ascii')
    .update(Buffer.from([0])).update(count);
  for (const song of songs) eligible.update(Buffer.from(song.id.replace(/-/g, ''), 'hex'));
  const manifest = {
    format: 'bethel-presenter-song-transfer', version: 1, intent: 'immutable-website-snapshot',
    branchId: ids[0], libraryId: payload.libraryId, snapshotId: payload.snapshotId,
    contentRevision: 'fictional-content', authorizationRevision: 'fictional-authorization',
    exportedAt: payload.exportedAt, leaseExpiresAt: '2026-12-24T01:00:00.000Z',
    payloadFormat: payload.format, payloadVersion: payload.version, songCount: songs.length,
    totalBytes: bytes.length, chunkBytes, chunkCount: Math.ceil(bytes.length / chunkBytes),
    payloadSha256: sha(bytes), eligibleIdsSha256: eligible.digest('hex'),
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest), { flag: 'wx' });
  for (let index = 0; index < manifest.chunkCount; index++) {
    const offset = index * chunkBytes;
    const chunk = bytes.subarray(offset, offset + chunkBytes);
    const name = path.join(chunksDir, String(index).padStart(6, '0'));
    fs.writeFileSync(`${name}.bin`, chunk, { flag: 'wx' });
    fs.writeFileSync(`${name}.json`, JSON.stringify({
      snapshotId: payload.snapshotId, index, offset, length: chunk.length, sha256: sha(chunk),
    }), { flag: 'wx' });
  }
  return { bytes, manifest };
}

test('website-shaped >6 MB split-UTF-8 fixture reaches the parser and offline review model', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'presenter-v2-website-shape-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const dir = path.join(root, 'fixture');
  const songs = websiteShapedSongs();
  const { bytes, manifest } = writeWebsiteShapedFixture(dir, songs);
  assert.ok(bytes.length > 6_000_000);
  assert.ok(Array.from({ length: manifest.chunkCount - 1 }, (_, index) => bytes[(index + 1) * manifest.chunkBytes])
    .some((byte) => (byte & 0xc0) === 0x80));
  const sentinel = path.join(root, 'unrelated.txt');
  fs.writeFileSync(sentinel, 'unchanged');
  const before = fs.readFileSync(path.join(dir, 'manifest.json'));
  const child = spawnSync(process.execPath, [path.join(__dirname, 'song-transfer-v2-file-check.cjs'), '--check', dir],
    { encoding: 'utf8', env: process.env });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), {
    result: 'experimental-parser-only', songCount: 3, addedInMockPreview: 3,
    authenticated: false, restoreAuthorityVerified: false, applyAllowed: false,
  });
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const parsed = parseExperimentalSnapshotV2(raw);
  assert.deepEqual(parsed.songs, songs);
  const empty = migrateExperimentalV1({ version: 1, generation: 0, songs: [], schedule: [] }, true);
  let nextId = 0;
  const preview = previewExperimentalMerge(empty, raw, () => `fictional-${++nextId}`);
  assert.deepEqual(preview.library.songs.map((item) => item.website.base.song), songs);
  assert.equal(preview.applyAllowed, false);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'manifest.json')), before);
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'unchanged');
});

test('file fixtures reject unsupported sizes, fields and unknown provenance without applying', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'presenter-v2-website-invalid-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const template = websiteShapedSongs()[1];
  const variants = [
    [{ title: 'T'.repeat(4097) }, /title/i],
    [{ sections: [{ kind: 'verse', label: 'L'.repeat(513), text: 'line' }] }, /label/i],
    [{ sections: [{ kind: 'verse', label: null, text: 'x'.repeat(20001) }] }, /section text/i],
    [{ sections: Array.from({ length: 100 }, () =>
      ({ kind: 'verse', label: null, text: Array(11).fill('x').join('\n\n') })) }, /1100 slides.*at most 1,000/i],
    [{ warnings: [{ code: 'private_detail' }] }, /warning/i],
    [{ restoreProvenance: { source: 'unknown' } }, /provenance/i],
    [{ lastRestoreEpoch: null }, /provenance/i],
    [{ ownerOnlyDetail: 'must not transfer' }, /unsupported fields/i],
  ];
  for (const [index, [changes, error]] of variants.entries()) {
    const dir = path.join(root, `fixture-${index}`);
    writeWebsiteShapedFixture(dir, [{ ...template, ...changes }]);
    assert.throws(() => checkFixture(dir, process.env.PRESENTER_V2_TEST_BUILD), error);
  }
});

test('file fixture accepts current exact title, label, section and slide boundaries', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'presenter-v2-website-boundary-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const song = websiteShapedSongs()[1];
  song.title = 'T'.repeat(4096);
  song.author = 'A'.repeat(4096);
  song.copyright = 'C'.repeat(4096);
  song.sections = Array.from({ length: 100 }, (_, index) => ({
    kind: 'verse', label: index === 0 ? 'L'.repeat(512) : null, text: 'x'.repeat(20_000),
  }));
  const dir = path.join(root, 'fixture');
  writeWebsiteShapedFixture(dir, [song]);
  const result = checkFixture(dir, process.env.PRESENTER_V2_TEST_BUILD);
  assert.equal(result.songCount, 1);
  assert.equal(result.authenticated, false);
  assert.equal(result.restoreAuthorityVerified, false);
  assert.equal(result.applyAllowed, false);
});
