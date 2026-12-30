const { createHash } = require('node:crypto');

const expected = [
  { bytes: 757, digest: '1b859eb351a2668e2ccbfd8ff98f9b9835f26bcbea58230269c4b165191fb302' },
  { bytes: 758, digest: '0945d1a7499661d31adc133e04e6dad095d425a784783f87c64aadb725bc8d98' },
];

function songV2Vector(variant) {
  if (variant !== 0 && variant !== 1) throw new Error('Unknown fictional vector.');
  const song = {
    id: '00000000-0000-0000-0000-000000000001', version: 1, revision: null, title: 'A/B',
    titleTamil: '\u0ba4\u0bae\u0bbf\u0bb4\u0bcd', author: null, copyright: null,
    publicationStatus: 'unpublished', sourceStatus: 'needs_review', reviewStatus: 'unverified',
    warnings: [{ code: 'unverified' }],
    sections: [{ kind: 'verse', label: null, text: 'First\r\n\r\n\u0ba4\u0bae\u0bbf\u0bb4\u0bcd \ud83d\ude00\u0001' }],
  };
  const root = {
    format: 'bethel-presenter-songs', version: 2, intent: 'website-full-snapshot',
    libraryId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    snapshotId: variant === 0 ? '11111111-1111-1111-1111-111111111111' : '22222222-2222-2222-2222-222222222222',
    snapshotAt: '2026-12-28T19:30:00.000Z', songCount: 1, songs: [song],
    completedAt: '2026-12-28T19:30:01.000Z', fileBytes: '000000000', sha256: '0'.repeat(64),
  };
  let raw = JSON.stringify(root);
  if (variant === 1) raw = raw.replace('"A/B"', '"A\\/B"');
  const bytes = Buffer.byteLength(raw, 'utf8');
  raw = raw.replace('"fileBytes":"000000000"', `"fileBytes":"${String(bytes).padStart(9, '0')}"`);
  const digest = createHash('sha256').update(raw, 'utf8').digest('hex');
  if (bytes !== expected[variant].bytes || digest !== expected[variant].digest) throw new Error('Fictional vector differs from independently calculated bytes or digest.');
  return Buffer.from(raw.slice(0, -66) + digest + '"}', 'utf8');
}

function emptySongV2Vector() {
  return Buffer.from('{"format":"bethel-presenter-songs","version":2,"intent":"website-full-snapshot","libraryId":"11111111-1111-4111-8111-111111111111","snapshotId":"22222222-2222-4222-8222-222222222222","snapshotAt":"2026-12-29T00:00:00.000Z","songCount":0,"songs":[],"completedAt":"2026-12-29T00:00:01.000Z","fileBytes":"000000389","sha256":"ed3fdfef8bac76849638424b30d3005b26a6578dc8ff2620d98b0cfc860bc0e5"}', 'utf8');
}

module.exports = { songV2Vector, emptySongV2Vector, expected };
