'use strict';

// Test-only adapter for a fictional website fixture; never imports or applies.
const path = require('node:path');
const { TextDecoder } = require('node:util');
const { inspect, strictJson, readBounded } = require('./song-transfer-mock.cjs');

function checkFixture(dir, buildDir) {
  if (!buildDir) throw new Error('PRESENTER_V2_TEST_BUILD is required.');
  const { parseExperimentalSnapshotV2, migrateExperimentalV1, previewExperimentalMerge } =
    require(path.join(buildDir, 'shared', 'songTransferV2.js'));
  const manifest = strictJson(readBounded(path.join(dir, 'manifest.json'), 64 * 1024), 'Manifest');
  const chunks = [];
  inspect(manifest, (index) => {
    const base = path.join(dir, 'chunks', String(index).padStart(6, '0'));
    const metadata = strictJson(readBounded(`${base}.json`, 64 * 1024), 'Chunk');
    const bytes = readBounded(`${base}.bin`, manifest.chunkBytes);
    chunks.push(bytes);
    return { metadata, bytes };
  });
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, manifest.totalBytes));
  const snapshot = parseExperimentalSnapshotV2(raw);
  const empty = migrateExperimentalV1({ version: 1, generation: 0, songs: [], schedule: [] }, true);
  let nextId = 0;
  const preview = previewExperimentalMerge(empty, raw, () => `fictional-${++nextId}`);
  if (preview.applyAllowed !== false || preview.added !== snapshot.songCount) throw new Error('Unsafe mock preview result.');
  return { result: 'experimental-parser-only', songCount: snapshot.songCount, addedInMockPreview: preview.added,
    authenticated: false, restoreAuthorityVerified: false, applyAllowed: false };
}

if (require.main === module) {
  try {
    const [option, dir, ...extra] = process.argv.slice(2);
    if (option !== '--check' || !dir || extra.length) throw new Error('Usage: node song-transfer-v2-file-check.cjs --check <fixture-directory>');
    console.log(JSON.stringify(checkFixture(dir, process.env.PRESENTER_V2_TEST_BUILD)));
  } catch (error) {
    console.error(`Experimental fixture error: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { checkFixture };
