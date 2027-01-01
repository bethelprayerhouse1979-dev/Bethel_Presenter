export interface ReferenceBook { number: number; names: string[] }
export interface ParsedReference { book: number; chapter: number | null; verse: number | null; endVerse: number | null }

// Short forms that are not simply the start of the book name. Values are the English names used by the bundled Bible.
const shortForms: Record<string, string> = {
  gn: 'Genesis', lv: 'Leviticus', nb: 'Numbers', nm: 'Numbers', dt: 'Deuteronomy', jsh: 'Joshua', jos: 'Joshua', jdg: 'Judges', jgs: 'Judges',
  rt: 'Ruth', rth: 'Ruth', '1sm': '1 Samuel', '2sm': '2 Samuel', '1kg': '1 Kings', '2kg': '2 Kings', '1kgs': '1 Kings', '2kgs': '2 Kings',
  jb: 'Job', ps: 'Psalm', pss: 'Psalm', psalms: 'Psalm', pr: 'Proverbs', prv: 'Proverbs', qoh: 'Ecclesiastes', sos: 'Song of Solomon',
  ss: 'Song of Solomon', sng: 'Song of Solomon', songofsongs: 'Song of Solomon', jr: 'Jeremiah', ezk: 'Ezekiel', dn: 'Daniel', jl: 'Joel',
  jnh: 'Jonah', mc: 'Micah', hb: 'Habakkuk', zp: 'Zephaniah', hg: 'Haggai', zc: 'Zechariah', ml: 'Malachi', mt: 'Matthew', mk: 'Mark',
  mr: 'Mark', mrk: 'Mark', lk: 'Luke', jn: 'John', jhn: 'John', jo: 'John', rm: 'Romans', phil: 'Philippians', php: 'Philippians', pp: 'Philippians',
  phm: 'Philemon', phlm: 'Philemon', '1tm': '1 Timothy', '2tm': '2 Timothy', jas: 'James', jm: 'James', '1pt': '1 Peter', '2pt': '2 Peter',
  '1jn': '1 John', '2jn': '2 John', '3jn': '3 John', '1jhn': '1 John', '2jhn': '2 John', '3jhn': '3 John', jd: 'Jude', rv: 'Revelation',
  revelations: 'Revelation',
};

const nameKey = (value: string) => value.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

// "jn 3 16", "John 3:16-18", "1jn4.8", "யோவான் 3 16". Best match first; an empty list means it is not a reference.
export function parseBibleReference(input: string, books: ReferenceBook[]): ParsedReference[] {
  const match = /^((?:[1-3]\s*)?[^\d:]+?)[\s.:,]*(?:(\d{1,3})(?:\s*[\s.:,v]\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?)?)?[\s.:,\-–—]*$/iu.exec(input.normalize('NFC').trim());
  const wanted = match ? nameKey(match[1]) : '';
  if (!match || !wanted) return [];
  const keyed = books.map((book) => ({ number: book.number, names: book.names.map(nameKey) }));
  const alias = shortForms[wanted];
  const ranked = [
    ...keyed.filter((book) => book.names.includes(wanted)),
    ...(alias ? keyed.filter((book) => book.names.includes(nameKey(alias))) : []),
    ...keyed.filter((book) => book.names.some((name) => name.startsWith(wanted))),
  ];
  const number = (value: string | undefined) => value && Number(value) > 0 ? Number(value) : null;
  const chapter = number(match[2]), verse = chapter ? number(match[3]) : null, end = verse ? number(match[4]) : null;
  return [...new Set(ranked.map((book) => book.number))].map((book) => ({ book, chapter, verse, endVerse: end && verse && end > verse ? end : null }));
}

export const searchText = (value: string) => value.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
