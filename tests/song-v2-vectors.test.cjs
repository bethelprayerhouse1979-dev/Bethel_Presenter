const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { canonicalEvidenceString, canonicalEvidenceSong } = require('../dist-electron/electron/songEvidence.cjs');
const { songV2Vector, emptySongV2Vector, expected } = require('./fixtures/song-v2-vectors.cjs');
const { parseWebsiteSnapshotV2, readWebsiteSnapshotV2File } = require('../dist-electron/shared/songTransferV2.js');

function canonical(value) {
  if (typeof value === 'string') return Buffer.concat([...canonicalEvidenceString([value])]).toString('utf8');
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value).map(([key, item]) => `${canonical(key)}:${canonical(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

test('fictional v2 vectors have independently calculated byte counts and zeroed-field digests', () => {
  for (const variant of [0, 1]) {
    const bytes = songV2Vector(variant);
    const raw = bytes.toString('utf8');
    const root = JSON.parse(raw);
    assert.equal(bytes.length, expected[variant].bytes);
    assert.equal(root.fileBytes, String(bytes.length).padStart(9, '0'));
    assert.equal(root.sha256, expected[variant].digest);
    assert.equal(createHash('sha256').update(raw.slice(0, -66) + '0'.repeat(64) + '"}').digest('hex'), root.sha256);
  }
});

test('website empty snapshot vector has distinct verified structural and actual digests', () => {
  const bytes = emptySongV2Vector();
  const raw = bytes.toString('utf8');
  const root = JSON.parse(raw);
  assert.equal(bytes.length, 389);
  assert.equal(root.fileBytes, '000000389');
  assert.deepEqual(root.songs, []);
  assert.equal(createHash('sha256').update(raw.slice(0, -66) + '0'.repeat(64) + '"}').digest('hex'),
    'ed3fdfef8bac76849638424b30d3005b26a6578dc8ff2620d98b0cfc860bc0e5');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    '81493c9665300493d8a513dee9c9746be75f921db7e10214faeef20342c93b53');
});

test('escape variants with distinct snapshot IDs have identical canonical song evidence', () => {
  const first = JSON.parse(songV2Vector(0).toString('utf8'));
  const second = JSON.parse(songV2Vector(1).toString('utf8'));
  assert.notEqual(first.snapshotId, second.snapshotId);
  assert.notEqual(first.sha256, second.sha256);
  assert.equal(canonical(first.songs[0]), canonical(second.songs[0]));
});

test('Presenter song evidence matches every website manifest evidence fixture', {
  skip: !process.env.PRESENTER_SONG_V2_MANIFEST,
}, async () => {
  const manifest = JSON.parse(await fs.readFile(process.env.PRESENTER_SONG_V2_MANIFEST, 'utf8'));
  let compared = 0;
  for (const vector of manifest.vectors) {
    if (vector.expected !== 'valid' || !vector.canonicalEvidenceBase64) continue;
    const root = JSON.parse(Buffer.from(vector.bytesBase64, 'base64').toString('utf8'));
    const actual = Buffer.concat([...canonicalEvidenceSong(root.songs[0])]);
    assert.deepEqual(actual, Buffer.from(vector.canonicalEvidenceBase64, 'base64'), vector.id);
    compared++;
  }
  assert.ok(compared > 0);
});

test('Presenter consumes every shared website v2 manifest vector with the declared result', {
  skip: !process.env.PRESENTER_SONG_V2_MANIFEST,
}, async () => {
  const manifest = JSON.parse(await fs.readFile(process.env.PRESENTER_SONG_V2_MANIFEST, 'utf8'));
  let compared = 0;
  for (const vector of manifest.vectors) {
    const bytes = Buffer.from(vector.bytesBase64, 'base64');
    let accepted = true;
    let message = '';
    try { parseWebsiteSnapshotV2(bytes.toString('utf8')); }
    catch (error) { accepted = false; message = String(error instanceof Error ? error.message : error); }
    if (vector.expected === 'valid') {
      assert.equal(accepted, true, `${vector.id}: ${message}`);
    } else {
      assert.equal(accepted, false, `${vector.id}: unexpectedly accepted`);
      assert.ok(message.length > 0, `${vector.id}: no rejection reason`);
    }
    compared++;
  }
  assert.equal(compared, manifest.vectors.length);
});

test('streamed 256 MiB boundary files are inclusive and reject the next byte', {
  skip: !process.env.PRESENTER_SONG_V2_BOUNDARY_TEST,
}, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'presenter-v2-boundary-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  function boundaryVector(target) {
    const fixed = (titleLength) => {
      const root = {
        format: 'bethel-presenter-songs', version: 2, intent: 'website-full-snapshot',
        libraryId: '11111111-1111-4111-8111-111111111111',
        snapshotId: '22222222-2222-4222-8222-222222222222',
        snapshotAt: '2026-12-29T00:00:00.000Z', songCount: 1,
        songs: [{
          id: '00000000-0000-0000-0000-000000000001', version: 1, revision: null,
          title: 'x'.repeat(titleLength), titleTamil: null, author: null, copyright: null,
          publicationStatus: 'published', sourceStatus: 'published', reviewStatus: 'reviewed',
          warnings: [], sections: [],
        }],
        completedAt: '2026-12-29T00:00:01.000Z', fileBytes: '000000000',
        sha256: '0'.repeat(64),
      };
      let raw = JSON.stringify(root);
      const size = Buffer.byteLength(raw, 'utf8');
      raw = raw.replace('"fileBytes":"000000000"', `"fileBytes":"${String(size).padStart(9, '0')}"`);
      const digestStart = raw.length - 66;
      const structural = raw.slice(0, digestStart) + '0'.repeat(64) + raw.slice(digestStart + 64);
      const digest = createHash('sha256').update(structural, 'utf8').digest('hex');
      return raw.slice(0, -66) + digest + '"}';
    };
    const zero = fixed(0);
    const titleLength = target - Buffer.byteLength(zero, 'utf8');
    const raw = fixed(titleLength);
    assert.equal(Buffer.byteLength(raw, 'utf8'), target);
    return Buffer.from(raw, 'utf8');
  }

  const rss = process.memoryUsage().rss;
  for (const target of [268435455, 268435456]) {
    const file = path.join(root, `${target}.json`);
    await fs.writeFile(file, boundaryVector(target));
    const result = await readWebsiteSnapshotV2File(file);
    assert.equal(result.readBytes, target);
    assert.equal(result.snapshot.songCount, 1);
  }
  const plus = path.join(root, '268435457.json');
  await fs.writeFile(plus, boundaryVector(268435456).subarray(0, 268435457));
  await fs.appendFile(plus, 'x');
  await assert.rejects(() => readWebsiteSnapshotV2File(plus), /256 MiB/);
  console.log(`boundary-rss-before-bytes=${rss};boundary-rss-after-bytes=${process.memoryUsage().rss}`);
});
