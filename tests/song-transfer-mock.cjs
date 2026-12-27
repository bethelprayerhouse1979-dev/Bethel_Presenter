'use strict';

// Offline fixture harness only: not a connector, a v2 parser, or an import path.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { TextDecoder } = require('node:util');

const MAX_BYTES = 64 * 1024 * 1024;
const MAX_CHUNKS = 65536;
const MAX_SONGS = 100000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const canonicalUuid = (value) => typeof value === 'string' && value.length === 36 && uuid.test(value);
const sha256 = /^[0-9a-f]{64}$/;
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

function keys(value, expected, context) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== expected.length ||
      expected.some((key) => !Object.hasOwn(value, key))) {
    throw new Error(`${context}: missing or unsupported fields`);
  }
}

function strictJson(bytes, context) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${context}: invalid UTF-8`);
  }
  const parsed = JSON.parse(text);
  let at = 0;
  const space = () => { while (/[ \t\r\n]/.test(text[at] || '\0')) at++; };
  function string() {
    const start = at++;
    while (at < text.length) {
      if (text[at] === '\\') { at += 2; continue; }
      if (text[at++] === '"') return JSON.parse(text.slice(start, at));
    }
    throw new Error(`${context}: invalid string`);
  }
  function value(depth) {
    if (depth > 64) throw new Error(`${context}: nesting exceeds mock limit`);
    space();
    if (text[at] === '"') { string(); return; }
    if (text[at] === '{') {
      at++; space();
      const seen = new Set();
      if (text[at] === '}') { at++; return; }
      for (;;) {
        space();
        const key = string();
        if (seen.has(key)) throw new Error(`${context}: duplicate JSON key`);
        seen.add(key);
        space(); at++; value(depth + 1); space();
        if (text[at++] === '}') return;
      }
    }
    if (text[at] === '[') {
      at++; space();
      if (text[at] === ']') { at++; return; }
      for (;;) {
        value(depth + 1); space();
        if (text[at++] === ']') return;
      }
    }
    while (at < text.length && !/[,}\] \t\r\n]/.test(text[at])) at++;
  }
  value(0);
  return parsed;
}

function idDigest(ids) {
  const values = ids.map((id) => {
    if (!canonicalUuid(id)) throw new Error('Invalid canonical song UUID');
    return Buffer.from(id.replace(/-/g, ''), 'hex');
  });
  for (let i = 1; i < values.length; i++) {
    if (Buffer.compare(values[i - 1], values[i]) >= 0) throw new Error('Song IDs must be unique and sorted');
  }
  const count = Buffer.alloc(8);
  count.writeBigUInt64BE(BigInt(values.length));
  const digest = createHash('sha256').update('bethel-presenter-eligible-song-ids-v1', 'ascii')
    .update(Buffer.from([0])).update(count);
  for (const id of values) digest.update(id);
  return digest.digest('hex');
}

const manifestKeys = ['format', 'version', 'intent', 'branchId', 'libraryId', 'snapshotId',
  'contentRevision', 'authorizationRevision', 'exportedAt', 'leaseExpiresAt', 'payloadFormat',
  'payloadVersion', 'songCount', 'totalBytes', 'chunkBytes', 'chunkCount', 'payloadSha256', 'eligibleIdsSha256'];
const payloadKeys = ['format', 'version', 'intent', 'libraryId', 'snapshotId', 'exportedAt', 'songCount', 'songs'];
const chunkKeys = ['snapshotId', 'index', 'offset', 'length', 'sha256'];

function validateManifest(m) {
  keys(m, manifestKeys, 'Manifest');
  if (m.format !== 'bethel-presenter-song-transfer' || m.version !== 1 ||
      m.intent !== 'immutable-website-snapshot' || m.payloadFormat !== 'bethel-presenter-songs' ||
      m.payloadVersion !== 2 || !canonicalUuid(m.branchId) ||
      ['libraryId', 'snapshotId', 'contentRevision', 'authorizationRevision'].some(
        (key) => typeof m[key] !== 'string' || !m[key].trim() || m[key].length > 200) ||
      ['exportedAt', 'leaseExpiresAt'].some((key) => {
        if (typeof m[key] !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(m[key])) return true;
        const date = new Date(m[key]);
        return !Number.isFinite(date.getTime()) || date.toISOString() !== m[key];
      }) ||
      !Number.isSafeInteger(m.songCount) || m.songCount < 0 || m.songCount > MAX_SONGS ||
      !Number.isSafeInteger(m.totalBytes) || m.totalBytes < 1 || m.totalBytes > MAX_BYTES ||
      !Number.isSafeInteger(m.chunkBytes) || m.chunkBytes < 1 || m.chunkBytes > MAX_BYTES ||
      !Number.isSafeInteger(m.chunkCount) || m.chunkCount < 1 || m.chunkCount > MAX_CHUNKS ||
      m.chunkCount !== Math.ceil(m.totalBytes / m.chunkBytes) ||
      typeof m.payloadSha256 !== 'string' || !sha256.test(m.payloadSha256) ||
      typeof m.eligibleIdsSha256 !== 'string' || !sha256.test(m.eligibleIdsSha256)) {
    throw new Error('Invalid or unsupported mock manifest');
  }
}

function inspect(manifest, getChunk) {
  validateManifest(manifest);
  const chunks = [];
  for (let index = 0; index < manifest.chunkCount; index++) {
    const { metadata, bytes } = getChunk(index);
    keys(metadata, chunkKeys, 'Chunk');
    const offset = index * manifest.chunkBytes;
    const length = Math.min(manifest.chunkBytes, manifest.totalBytes - offset);
    if (!Buffer.isBuffer(bytes) || metadata.snapshotId !== manifest.snapshotId || metadata.index !== index ||
        metadata.offset !== offset || metadata.length !== length || bytes.length !== length ||
        typeof metadata.sha256 !== 'string' || !sha256.test(metadata.sha256) || hash(bytes) !== metadata.sha256) {
      throw new Error(`Invalid chunk ${index}`);
    }
    chunks.push(bytes);
  }
  const payloadBytes = Buffer.concat(chunks, manifest.totalBytes);
  if (hash(payloadBytes) !== manifest.payloadSha256) throw new Error('Payload digest mismatch');
  const payload = strictJson(payloadBytes, 'Payload');
  keys(payload, payloadKeys, 'Payload');
  if (payload.format !== manifest.payloadFormat || payload.version !== manifest.payloadVersion ||
      payload.intent !== 'website-full-snapshot' || payload.libraryId !== manifest.libraryId ||
      payload.snapshotId !== manifest.snapshotId || payload.exportedAt !== manifest.exportedAt ||
      payload.songCount !== manifest.songCount || !Array.isArray(payload.songs) ||
      payload.songs.length !== manifest.songCount) throw new Error('Payload envelope mismatch');
  const ids = payload.songs.map((song) => {
    if (!song || typeof song !== 'object' || Array.isArray(song)) throw new Error('Invalid song record');
    return song.id;
  });
  if (idDigest(ids) !== manifest.eligibleIdsSha256) throw new Error('Eligible ID digest mismatch');
  return { result: 'framing-checked-only', songCount: ids.length, totalBytes: payloadBytes.length,
    authenticated: false, restoreAuthorityVerified: false, applyAllowed: false };
}

function readBounded(file, limit) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    if (size > limit) throw new Error('Fixture file exceeds mock limit');
    const bytes = Buffer.alloc(size + 1);
    let read = 0;
    while (read < bytes.length) {
      const count = fs.readSync(fd, bytes, read, bytes.length - read, null);
      if (count === 0) break;
      read += count;
    }
    if (read !== size) throw new Error('Fixture file changed while reading');
    return bytes.subarray(0, read);
  } finally {
    fs.closeSync(fd);
  }
}

function inspectDirectory(dir) {
  const manifest = strictJson(readBounded(path.join(dir, 'manifest.json'), 64 * 1024), 'Manifest');
  validateManifest(manifest);
  return inspect(manifest, (index) => {
    const base = path.join(dir, 'chunks', String(index).padStart(6, '0'));
    return {
      metadata: strictJson(readBounded(`${base}.json`, 64 * 1024), 'Chunk'),
      bytes: readBounded(`${base}.bin`, manifest.chunkBytes),
    };
  });
}

function makeSample(dir) {
  // mkdir without recursive mode refuses an existing directory.
  fs.mkdirSync(dir);
  fs.mkdirSync(path.join(dir, 'chunks'));
  const id = '123e4567-e89b-12d3-a456-426614174000';
  const payload = { format: 'bethel-presenter-songs', version: 2, intent: 'website-full-snapshot',
    libraryId: 'fictional-library', snapshotId: 'fictional-snapshot', exportedAt: '2026-12-24T00:00:00.000Z',
    songCount: 1, songs: [{ id, version: 1, revision: null, title: 'Fictional', titleTamil: null,
      author: null, copyright: null, status: 'needs_review', reviewStatus: 'unverified', warnings: [],
      lastRestoreEpoch: 0, restoreProvenance: null,
      sections: [{ kind: 'verse', label: 'Verse 1', text: '\u0b9a\u0bcb\u0ba4\u0ba9\u0bc8\n\nSecond block' }] }] };
  const bytes = Buffer.from(JSON.stringify(payload), 'utf8');
  const chunkBytes = 17;
  const manifest = { format: 'bethel-presenter-song-transfer', version: 1, intent: 'immutable-website-snapshot',
    branchId: '00000000-0000-0000-0000-000000000001', libraryId: payload.libraryId, snapshotId: payload.snapshotId,
    contentRevision: 'fictional-content', authorizationRevision: 'fictional-authorization', exportedAt: payload.exportedAt,
    leaseExpiresAt: '2026-12-24T01:00:00.000Z', payloadFormat: payload.format, payloadVersion: payload.version,
    songCount: 1, totalBytes: bytes.length, chunkBytes, chunkCount: Math.ceil(bytes.length / chunkBytes),
    payloadSha256: hash(bytes), eligibleIdsSha256: idDigest([id]) };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  for (let index = 0; index < manifest.chunkCount; index++) {
    const offset = index * chunkBytes;
    const chunk = bytes.subarray(offset, offset + chunkBytes);
    const base = path.join(dir, 'chunks', String(index).padStart(6, '0'));
    fs.writeFileSync(`${base}.bin`, chunk);
    fs.writeFileSync(`${base}.json`, JSON.stringify({ snapshotId: manifest.snapshotId, index, offset,
      length: chunk.length, sha256: hash(chunk) }));
  }
}

if (require.main === module) {
  try {
    const [command, dir, ...extra] = process.argv.slice(2);
    if (!dir || extra.length || !['--make-sample', '--check'].includes(command)) {
      throw new Error('Usage: node tests\\song-transfer-mock.cjs --make-sample <new-directory> | --check <fixture-directory>');
    }
    if (command === '--make-sample') {
      makeSample(dir);
      console.log('Fictional fixture created; no Presenter library was accessed.');
    } else {
      console.log(JSON.stringify(inspectDirectory(dir)));
    }
  } catch (error) {
    console.error(`Mock fixture error: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { inspect, inspectDirectory, makeSample, strictJson, idDigest, readBounded };
