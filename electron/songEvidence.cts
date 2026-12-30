/**
 * Encode chunks of one decoded string for canonical song evidence. Consumers
 * must discard staged output if iteration fails.
 */
export interface WebsiteSongEvidence {
  id: string;
  version: number;
  revision: string | null;
  title: string;
  titleTamil: string | null;
  author: string | null;
  copyright: string | null;
  publicationStatus: 'published' | 'unpublished';
  sourceStatus: 'published' | 'needs_review' | 'conflict';
  reviewStatus: 'reviewed' | 'unverified';
  warnings: { code: 'unverified' | 'needs_attention' }[];
  sections: { kind: 'verse' | 'chorus' | 'pre-chorus' | 'bridge' | 'other' | 'unclassified'; label: string | null; text: string }[];
}

const canonicalUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const warningCodes = new Set(['unverified', 'needs_attention']);
const sectionKinds = new Set(['verse', 'chorus', 'pre-chorus', 'bridge', 'other', 'unclassified']);

export function* canonicalEvidenceString(chunks: Iterable<string>): Generator<Buffer> {
  let output = '"';
  let pendingHigh = '';

  function appendScalar(scalar: string, code: number): void {
    if (code === 0) throw new Error('Song evidence contains source-unsupported U+0000.');
    if (code < 0x20) output += `\\u${code.toString(16).padStart(4, '0')}`;
    else if (scalar === '"' || scalar === '\\') output += `\\${scalar}`;
    else output += scalar;
  }

  for (const chunk of chunks) {
    for (let index = 0; index < chunk.length; index++) {
      const code = chunk.charCodeAt(index);
      if (pendingHigh) {
        if (code < 0xdc00 || code > 0xdfff) throw new Error('Song evidence contains an unpaired surrogate.');
        appendScalar(pendingHigh + chunk[index], 0x10000);
        pendingHigh = '';
      } else if (code >= 0xd800 && code <= 0xdbff) {
        pendingHigh = chunk[index];
      } else if (code >= 0xdc00 && code <= 0xdfff) {
        throw new Error('Song evidence contains an unpaired surrogate.');
      } else {
        appendScalar(chunk[index], code);
      }
      if (output.length >= 4096) {
        yield Buffer.from(output, 'utf8');
        output = '';
      }
    }
  }
  if (pendingHigh) throw new Error('Song evidence contains an unpaired surrogate.');
  yield Buffer.from(output + '"', 'utf8');
}

export function* canonicalEvidenceSong(song: WebsiteSongEvidence): Generator<Buffer> {
  if (!canonicalUuid.test(song.id) || !Number.isSafeInteger(song.version) || song.version < 1 ||
      (song.revision !== null && !canonicalUuid.test(song.revision)) ||
      (song.publicationStatus !== 'published' && song.publicationStatus !== 'unpublished') ||
      !['published', 'needs_review', 'conflict'].includes(song.sourceStatus) ||
      ((song.sourceStatus === 'published') !== (song.publicationStatus === 'published')) ||
      (song.reviewStatus !== 'reviewed' && song.reviewStatus !== 'unverified') ||
      !Array.isArray(song.warnings) || !Array.isArray(song.sections)) {
    throw new Error('Song evidence metadata is invalid.');
  }
  const seenWarnings = new Set<string>();
  for (const warning of song.warnings) {
    if (!warning || !warningCodes.has(warning.code) || seenWarnings.has(warning.code)) {
      throw new Error('Song evidence warning is invalid or duplicated.');
    }
    seenWarnings.add(warning.code);
  }
  for (const section of song.sections) {
    if (!section || !sectionKinds.has(section.kind) ||
        (section.label !== null && typeof section.label !== 'string') || typeof section.text !== 'string') {
      throw new Error('Song evidence section is invalid.');
    }
  }
  const field = function* (name: string, value: string | number | null, comma: boolean): Generator<Buffer> {
    if (comma) yield Buffer.from(',', 'ascii');
    yield* canonicalEvidenceString([name]);
    yield Buffer.from(':', 'ascii');
    if (typeof value === 'string') yield* canonicalEvidenceString([value]);
    else yield Buffer.from(value === null ? 'null' : String(value), 'ascii');
  };
  yield Buffer.from('{', 'ascii');
  const fields: [string, string | number | null][] = [
    ['id', song.id], ['version', song.version], ['revision', song.revision], ['title', song.title],
    ['titleTamil', song.titleTamil], ['author', song.author], ['copyright', song.copyright],
    ['publicationStatus', song.publicationStatus], ['sourceStatus', song.sourceStatus], ['reviewStatus', song.reviewStatus],
  ];
  for (let index = 0; index < fields.length; index++) yield* field(fields[index][0], fields[index][1], index !== 0);
  yield Buffer.from(',"warnings":[', 'ascii');
  for (let index = 0; index < song.warnings.length; index++) {
    if (index) yield Buffer.from(',', 'ascii');
    yield Buffer.from('{"code":', 'ascii');
    yield* canonicalEvidenceString([song.warnings[index].code]);
    yield Buffer.from('}', 'ascii');
  }
  yield Buffer.from('],"sections":[', 'ascii');
  for (let index = 0; index < song.sections.length; index++) {
    if (index) yield Buffer.from(',', 'ascii');
    const section = song.sections[index];
    yield Buffer.from('{"kind":', 'ascii');
    yield* canonicalEvidenceString([section.kind]);
    yield Buffer.from(',"label":', 'ascii');
    if (section.label === null) yield Buffer.from('null', 'ascii');
    else yield* canonicalEvidenceString([section.label]);
    yield Buffer.from(',"text":', 'ascii');
    yield* canonicalEvidenceString([section.text]);
    yield Buffer.from('}', 'ascii');
  }
  yield Buffer.from(']}', 'ascii');
}
