const { test } = require('node:test');
const assert = require('node:assert/strict');
const { canonicalEvidenceString, canonicalEvidenceSong } = require('../dist-electron/electron/songEvidence.cjs');

const encode = chunks => Buffer.concat([...canonicalEvidenceString(chunks)]).toString('utf8');

test('canonical song strings preserve decoded text and escape controls consistently', () => {
  const expected = '"Tamil தமிழ் \\u000d\\u000a\\u0001\\"\\\\ 😀"';
  assert.equal(encode(['Tamil தமிழ் \r\n\u0001"\\ 😀']), expected);
  assert.equal(encode(['Tamil தமிழ் \r', '\n\u0001"\\ \ud83d', '\ude00']), expected);
  assert.equal(JSON.parse(expected), 'Tamil தமிழ் \r\n\u0001"\\ 😀');
  assert.equal(encode(['']), '""');
});

test('canonical song strings reject NUL and unpaired surrogates across chunks', () => {
  for (const chunks of [['\0'], ['\ud800'], ['\udc00'], ['\ud800', '', 'x']]) {
    assert.throws(() => [...canonicalEvidenceString(chunks)], /U\+0000|unpaired surrogate/);
  }
});

test('canonical song strings emit bounded chunks without truncating long values', () => {
  const value = 'தமிழ்😀\n'.repeat(100_000);
  const chunks = [...canonicalEvidenceString([value])];
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every(chunk => chunk.length <= 16_400));
  assert.equal(JSON.parse(Buffer.concat(chunks).toString('utf8')), value);
});

test('canonical song evidence validates contract metadata before encoding', () => {
  const song = {
    id: '00000000-0000-0000-0000-000000000001', version: 1, revision: null, title: 'Title',
    titleTamil: null, author: null, copyright: null, publicationStatus: 'unpublished',
    sourceStatus: 'needs_review', reviewStatus: 'unverified', warnings: [{ code: 'unverified' }],
    sections: [{ kind: 'verse', label: null, text: '' }],
  };
  assert.ok(Buffer.concat([...canonicalEvidenceSong(song)]).length > 0);
  for (const patch of [
    { version: 0 },
    { revision: 'NOT-A-UUID' },
    { publicationStatus: 'published' },
    { warnings: [{ code: 'private_issue' }] },
    { warnings: [{ code: 'unverified' }, { code: 'unverified' }] },
    { sections: [{ kind: 'unknown', label: null, text: '' }] },
  ]) assert.throws(() => [...canonicalEvidenceSong({ ...song, ...patch })]);
});
