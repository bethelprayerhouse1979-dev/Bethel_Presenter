'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { inspect, inspectDirectory, makeSample, strictJson, idDigest } = require('./song-transfer-mock.cjs');
const vectors = require('./song-transfer-candidate-vectors.json');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'presenter-transfer-mock-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const dir = path.join(root, 'fixture');
  makeSample(dir);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const getChunk = (index) => {
    const base = path.join(dir, 'chunks', String(index).padStart(6, '0'));
    return { metadata: JSON.parse(fs.readFileSync(`${base}.json`, 'utf8')), bytes: fs.readFileSync(`${base}.bin`) };
  };
  return { dir, manifest, getChunk };
}

test('fixture directory interface checks fictional bytes without applying or trusting them', (t) => {
  const { dir, manifest } = fixture(t);
  const cli = path.join(__dirname, 'song-transfer-mock.cjs');
  const second = path.join(path.dirname(dir), 'second-fixture');
  execFileSync(process.execPath, [cli, '--make-sample', second]);
  const result = JSON.parse(execFileSync(process.execPath,
    [cli, '--check', second], { encoding: 'utf8' }));
  assert.deepEqual(result, { result: 'framing-checked-only', songCount: 1, totalBytes: manifest.totalBytes,
    authenticated: false, restoreAuthorityVerified: false, applyAllowed: false });
  assert.throws(() => makeSample(dir), /exist/i);
});

test('accepts a separately constructed file fixture and rejects an incomplete descriptor', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'independent-transfer-fixture-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const chunksDir = path.join(root, 'chunks');
  fs.mkdirSync(chunksDir);
  const ids = ['00000000-0000-0000-0000-000000000001', '123e4567-e89b-12d3-a456-426614174000'];
  const payload = {
    format: 'bethel-presenter-songs', version: 2, intent: 'website-full-snapshot',
    libraryId: 'independent-library', snapshotId: 'independent-snapshot',
    exportedAt: '2026-12-24T00:00:00.000Z', songCount: 2,
    songs: ids.map((id, index) => ({
      id, version: 1, revision: null, title: `Fictional ${index}`, titleTamil: null,
      author: null, copyright: null, status: index ? 'needs_review' : 'published',
      reviewStatus: 'unverified', warnings: [], lastRestoreEpoch: 0, restoreProvenance: null,
      sections: [{ kind: 'verse', label: 'Verse 1', text: '\u0b9a\u0bcb\u0ba4\u0ba9\u0bc8\n\nSecond slide' }],
    })),
  };
  const bytes = Buffer.from(JSON.stringify(payload), 'utf8');
  const chunkBytes = 31;
  const manifest = {
    format: 'bethel-presenter-song-transfer', version: 1, intent: 'immutable-website-snapshot',
    branchId: '00000000-0000-0000-0000-000000000002', libraryId: payload.libraryId,
    snapshotId: payload.snapshotId, contentRevision: 'independent-content',
    authorizationRevision: 'independent-authorization', exportedAt: payload.exportedAt,
    leaseExpiresAt: '2026-12-24T01:00:00.000Z', payloadFormat: payload.format, payloadVersion: 2,
    songCount: 2, totalBytes: bytes.length, chunkBytes, chunkCount: Math.ceil(bytes.length / chunkBytes),
    payloadSha256: createHash('sha256').update(bytes).digest('hex'),
    eligibleIdsSha256: '32489b09c52cd0a98b7a75318d571e69df42b4575853b6c561a9c44b102bb034',
  };
  const manifestFile = path.join(root, 'manifest.json');
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  for (let index = 0; index < manifest.chunkCount; index++) {
    const offset = index * chunkBytes;
    const part = bytes.subarray(offset, Math.min(offset + chunkBytes, bytes.length));
    const prefix = path.join(chunksDir, String(index).padStart(6, '0'));
    fs.writeFileSync(`${prefix}.bin`, part);
    fs.writeFileSync(`${prefix}.json`, JSON.stringify({
      snapshotId: payload.snapshotId, index, offset, length: part.length,
      sha256: createHash('sha256').update(part).digest('hex'),
    }));
  }
  const cli = path.join(__dirname, 'song-transfer-mock.cjs');
  const check = () => spawnSync(process.execPath, [cli, '--check', root], { encoding: 'utf8' });
  const firstChunk = path.join(chunksDir, '000000.bin');
  const originalChunk = fs.readFileSync(firstChunk);
  const originalManifest = fs.readFileSync(manifestFile);
  const accepted = check();
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.deepEqual(JSON.parse(accepted.stdout), {
    result: 'framing-checked-only', songCount: 2, totalBytes: bytes.length,
    authenticated: false, restoreAuthorityVerified: false, applyAllowed: false,
  });
  assert.deepEqual(fs.readFileSync(firstChunk), originalChunk);
  assert.deepEqual(fs.readFileSync(manifestFile), originalManifest);
  const tampered = Buffer.from(originalChunk);
  tampered[0] ^= 1;
  fs.writeFileSync(firstChunk, tampered);
  const corrupt = check();
  assert.equal(corrupt.status, 1);
  assert.match(corrupt.stderr, /invalid chunk/i);
  assert.equal(corrupt.stdout, '');
  fs.writeFileSync(firstChunk, originalChunk);
  delete manifest.authorizationRevision;
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  const rejected = check();
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /manifest/i);
  assert.equal(rejected.stdout, '');
});

test('matches independent candidate vectors and requires canonical sorted IDs', () => {
  assert.equal(idDigest([]), vectors.digest.vectors[0].sha256);
  const ids = [...vectors.digest.vectors[1].ids].sort();
  assert.equal(idDigest(ids), vectors.digest.vectors[1].sha256);
  assert.throws(() => idDigest(ids.toReversed ? ids.toReversed() : [...ids].reverse()), /sorted/i);
  assert.throws(() => idDigest([ids[0], ids[0]]), /unique/i);
  assert.throws(() => idDigest([ids[1].toUpperCase()]), /canonical/i);
  for (const suffix of ['\n', '\r', '\r\n', '\u2028', '\u2029']) {
    assert.throws(() => idDigest([ids[1] + suffix]), /canonical/i);
  }
});

test('interruption never produces a result; a fresh complete check succeeds', (t) => {
  const { manifest, getChunk } = fixture(t);
  assert.throws(() => inspect(manifest, (index) => {
    if (index === 2) throw new Error('simulated interruption');
    return getChunk(index);
  }), /simulated interruption/);
  assert.equal(inspect(manifest, getChunk).applyAllowed, false);
});

test('rejects altered, missing, reordered and wrongly identified chunks', (t) => {
  const { manifest, getChunk } = fixture(t);
  assert.throws(() => inspect(manifest, (index) => {
    const chunk = getChunk(index);
    if (index === 0) chunk.bytes[0] ^= 1;
    return chunk;
  }), /invalid chunk/i);
  assert.throws(() => inspect(manifest, (index) => getChunk(index === 0 ? 1 : index)), /invalid chunk/i);
  assert.throws(() => inspect(manifest, (index) => {
    if (index === 1) throw new Error('missing chunk');
    return getChunk(index);
  }), /missing chunk/);
  assert.throws(() => inspect(manifest, (index) => {
    const chunk = getChunk(index);
    if (index === 0) chunk.metadata.snapshotId = 'different';
    return chunk;
  }), /invalid chunk/i);
  assert.throws(() => inspect({ ...manifest, payloadSha256: '0'.repeat(64) }, getChunk), /payload digest/i);
  assert.throws(() => inspect({ ...manifest, eligibleIdsSha256: '0'.repeat(64) }, getChunk), /eligible id digest/i);
});

test('rejects unsupported sizes, inconsistent descriptors and malformed JSON', (t) => {
  const { manifest, getChunk } = fixture(t);
  assert.throws(() => inspect({ ...manifest, totalBytes: 64 * 1024 * 1024 + 1 }, getChunk), /manifest/i);
  assert.throws(() => inspect({ ...manifest, chunkCount: manifest.chunkCount + 1 }, getChunk), /manifest/i);
  assert.throws(() => inspect({ ...manifest, payloadVersion: 1 }, getChunk), /manifest/i);
  for (const suffix of ['\n', '\r', '\r\n', '\u2028', '\u2029']) {
    assert.throws(() => inspect({ ...manifest, branchId: manifest.branchId + suffix }, getChunk), /manifest/i);
  }
  assert.throws(() => inspect({ ...manifest, libraryId: 'other' }, getChunk), /envelope/i);
  assert.throws(() => strictJson(Buffer.from('{"id":1,"\\u0069d":2}'), 'fixture'), /duplicate/i);
  assert.throws(() => strictJson(Buffer.from([0xc3, 0x28]), 'fixture'), /UTF-8/i);
});

test('rejects invalid payload JSON even when chunk and payload hashes match', (t) => {
  const { manifest, getChunk } = fixture(t);
  const original = Buffer.concat(Array.from({ length: manifest.chunkCount }, (_, index) => getChunk(index).bytes));
  const duplicate = Buffer.from(original.toString('utf8').replace('"version":2', '"version":2,"version":2'), 'utf8');
  const altered = Buffer.from(original);
  altered[0] = 0xff;
  for (const [bytes, expected] of [[duplicate, /duplicate/i], [altered, /UTF-8/i]]) {
    const descriptor = { ...manifest, totalBytes: bytes.length,
      chunkCount: Math.ceil(bytes.length / manifest.chunkBytes), payloadSha256: hash(bytes) };
    assert.throws(() => inspect(descriptor, (index) => {
      const offset = index * descriptor.chunkBytes;
      const part = bytes.subarray(offset, offset + descriptor.chunkBytes);
      return { metadata: { snapshotId: descriptor.snapshotId, index, offset,
        length: part.length, sha256: hash(part) }, bytes: part };
    }), expected);
  }
});

test('UTF-8 characters may cross chunks and checks include the final raw bytes', (t) => {
  const { dir, manifest, getChunk } = fixture(t);
  const chunks = Array.from({ length: manifest.chunkCount }, (_, index) => getChunk(index).bytes);
  const bytes = Buffer.concat(chunks);
  const utf8Start = bytes.indexOf(Buffer.from('\u0b9a', 'utf8'));
  assert.ok(utf8Start >= 0);
  // The fixture uses small chunks; at least one Tamil character crosses a boundary.
  const tamil = Buffer.from('\u0b9a\u0bcb\u0ba4\u0ba9\u0bc8', 'utf8');
  const start = bytes.indexOf(tamil);
  assert.ok(Array.from({ length: 5 }, (_, i) => (start + i * 3) % manifest.chunkBytes)
    .some((offset) => offset > manifest.chunkBytes - 3));
  assert.equal(hash(bytes), manifest.payloadSha256);
  assert.equal(inspectDirectory(dir).applyAllowed, false);
});
