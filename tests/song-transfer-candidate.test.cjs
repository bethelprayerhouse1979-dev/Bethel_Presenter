const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { TextDecoder } = require('node:util');
const fixture = require('./song-transfer-candidate-vectors.json');

// These isolated reference checks do not implement or validate Presenter sync.
function candidateIdDigest(ids) {
  const canonicalUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  if (!ids.every((id) => typeof id === 'string' && id.length === 36 && canonicalUuid.test(id))) throw new Error('Invalid canonical UUID.');
  const bytes = ids.map((id) => Buffer.from(id.replace(/-/g, ''), 'hex')).sort(Buffer.compare);
  if (bytes.some((value, index) => index > 0 && value.equals(bytes[index - 1]))) throw new Error('Duplicate UUID.');
  const count = Buffer.alloc(8);
  count.writeBigUInt64BE(BigInt(bytes.length));
  return createHash('sha256')
    .update(Buffer.from(fixture.digest.domainAscii, 'ascii'))
    .update(Buffer.from(fixture.digest.domainTerminatorHex, 'hex'))
    .update(count)
    .update(Buffer.concat(bytes))
    .digest('hex');
}

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function resumeDecision(staged, current, proofs) {
  if (!proofs.authenticated || !proofs.authorizationProven || !proofs.freshnessProven ||
      !proofs.leaseActive || current.state !== 'current') return { resume: false, reviewRequired: true };
  const identity = ['branchId', 'libraryId', 'snapshotId', 'payloadSha256', 'eligibleIdsSha256',
    'totalBytes', 'chunkBytes', 'chunkCount', 'songCount'];
  if (identity.some((key) => staged[key] === undefined || staged[key] === null ||
      current[key] === undefined || current[key] === null || staged[key] !== current[key]) ||
      staged.contentRevision !== current.contentRevision ||
      !staged.authorizationRevision || !staged.contentRevision ||
      !current.authorizationRevision || !current.contentRevision) return { resume: false, reviewRequired: true };
  return { resume: true, reviewRequired: staged.authorizationRevision !== current.authorizationRevision };
}

test('candidate UUID digest agrees with the reference vectors', () => {
  for (const vector of fixture.digest.vectors) {
    assert.equal(candidateIdDigest(vector.ids), vector.sha256, vector.name);
    assert.equal(candidateIdDigest([...vector.ids].reverse()), vector.sha256, vector.name);
  }
});

test('candidate UUID digest rejects alternate spellings and duplicates', () => {
  const id = '123e4567-e89b-12d3-a456-426614174000';
  assert.throws(() => candidateIdDigest([id, id]), /duplicate/i);
  assert.throws(() => candidateIdDigest([id.toUpperCase()]), /canonical/i);
  assert.throws(() => candidateIdDigest([` ${id}`]), /canonical/i);
  assert.throws(() => candidateIdDigest([`{${id}}`]), /canonical/i);
  for (const suffix of ['\n', '\r', '\r\n', '\u2028', '\u2029']) {
    assert.throws(() => candidateIdDigest([id + suffix]), /canonical/i);
  }
  assert.throws(() => candidateIdDigest(['\uff11\uff12\uff13e4567-e89b-12d3-a456-426614174000']), /canonical/i);
});

test('candidate byte chunks preserve UTF-8 across split characters and detect changes', () => {
  const bytes = Buffer.from(fixture.chunks.payloadUtf8Hex, 'hex');
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += fixture.chunks.chunkBytes) {
    chunks.push(bytes.subarray(offset, offset + fixture.chunks.chunkBytes));
  }
  assert.throws(() => new TextDecoder('utf-8', { fatal: true }).decode(chunks[0]));
  const reassembled = Buffer.concat(chunks);
  assert.equal(hash(reassembled), fixture.chunks.payloadSha256);
  assert.equal(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(reassembled)).text, fixture.chunks.text);
  const changed = Buffer.from(reassembled);
  changed[0] ^= 1;
  assert.notEqual(hash(changed), fixture.chunks.payloadSha256);
  assert.notEqual(hash(Buffer.concat([...chunks].reverse())), fixture.chunks.payloadSha256);
  assert.notEqual(hash(Buffer.concat(chunks.slice(0, -1))), fixture.chunks.payloadSha256);
  assert.notEqual(hash(Buffer.concat([...chunks, chunks[0]])), fixture.chunks.payloadSha256);
});

test('candidate resume model excludes lease expiry from identity and fails closed on unknown proofs', () => {
  const staged = {
    branchId: 'branch', libraryId: 'library', snapshotId: 'snapshot',
    payloadSha256: 'payload', eligibleIdsSha256: 'ids',
    totalBytes: 26, chunkBytes: 10, chunkCount: 3, songCount: 2,
    contentRevision: 'content-1', authorizationRevision: 'auth-1',
    leaseExpiresAt: '2026-12-24T11:00:00.000Z',
  };
  const current = { ...staged, state: 'current', leaseExpiresAt: '2026-12-24T12:00:00.000Z' };
  const proofs = { authenticated: true, authorizationProven: true, freshnessProven: true, leaseActive: true };
  assert.deepEqual(resumeDecision(staged, current, proofs), { resume: true, reviewRequired: false });
  assert.deepEqual(resumeDecision(staged, { ...current, authorizationRevision: 'auth-2' }, proofs),
    { resume: true, reviewRequired: true });
  for (const field of Object.keys(proofs)) {
    assert.equal(resumeDecision(staged, current, { ...proofs, [field]: false }).resume, false, field);
  }
  for (const altered of [
    { state: 'superseded' }, { snapshotId: 'other' }, { branchId: 'other' },
    { contentRevision: 'content-2' }, { payloadSha256: 'different' }, { authorizationRevision: '' },
  ]) {
    assert.equal(resumeDecision(staged, { ...current, ...altered }, proofs).resume, false);
  }
  assert.equal(resumeDecision({ ...staged, authorizationRevision: '' }, current, proofs).resume, false);
  assert.equal(resumeDecision({ ...staged, payloadSha256: undefined },
    { ...current, payloadSha256: undefined }, proofs).resume, false);
});
