const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { defaultAnnouncementDesign } = require('../dist-electron/shared/announcements.js');
const { parseAnnouncementLive } = require('../dist-electron/shared/announcementPresentation.js');

const filename = path.join(__dirname, '..', 'src', 'announcementSlides.ts');
const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const source = new Module(filename, module);
source.filename = filename;
source.paths = module.paths;
source._compile(compiled, filename);
const { buildAnnouncementSlides, paginateAnnouncement, createAnnouncementSheet } = source.exports;

const local = en => ({ en, ta: null });
const design = { ...defaultAnnouncementDesign, language: 'en' };
const occurrence = (id, date) => ({
  id, meetingId: null, seriesId: null, date, time: '10:00', durationMinutes: null,
  title: local(id), details: local(null), venue: local(null),
  cancelled: false, changed: false, onlineUrl: null, venueMapUrl: null,
});
const post = (extra = {}) => ({
  id: 'post', revision: 'r1', kind: 'text', category: 'ANNOUNCEMENT', title: local('Announcement'),
  body: { en: null, ta: null },
  visibility: { showFrom: '2027-01-01', showThrough: '2027-01-10', expiresAt: '2027-01-10T18:30:00.000Z' },
  ...extra,
});
const snapshot = p => ({
  format: 'bethel-presenter-announcements', version: 2, sourceId: 'site', snapshotId: 'one',
  generatedAt: '2027-01-01T08:30:00.000Z', branchId: 'branch', branchName: 'Branch',
  timezone: 'Asia/Kolkata', asOfDate: '2027-01-01', complete: true, itemCount: 1,
  announcements: [p], assets: [],
});

test('2/1/2/1/5 week lists all eleven services on the board and repeats none without extra details', () => {
  const counts = [2, 1, 2, 1, 5], dates = ['04', '06', '08', '09', '10'];
  const occurrences = counts.flatMap((count, i) => Array.from({ length: count }, (_, n) =>
    occurrence(`Meeting ${i}-${n}`, `2027-01-${dates[i]}`)));
  const p = post({ kind: 'weekly', category: 'WEEKLY_SCHEDULE', week: { from: '2027-01-04', to: '2027-01-10' }, occurrences });
  p.occurrences[0].durationMinutes = 90;
  const build = () => buildAnnouncementSlides(p, snapshot(p), design, [], () => true);
  let slides = build();
  const board = slides.find(slide => slide.kind === 'board');
  assert.deepEqual(board.units.map(unit => unit.meetings.length), counts);
  assert.deepEqual(board.units[0].meetings.map(unit => unit.title), ['Meeting 0-0', 'Meeting 0-1']);
  assert.deepEqual([board.units[0].day, board.units[0].weekday], ['4', 'Mon']);
  assert.deepEqual(slides.map(slide => slide.kind), ['opening', 'board']);
  p.occurrences[0].details = local('Bring your Bible');
  p.occurrences[1].changed = true;
  slides = build();
  const extra = slides.filter(slide => slide.kind === 'rows').flatMap(slide => slide.units);
  assert.deepEqual(extra.map(unit => unit.title), ['Meeting 0-0']);
  assert.match(extra[0].text, /Bring your Bible/);
  assert.ok(extra[0].text.includes('90 minutes'));
});

test('Tamil times use day-period words and a single-date meeting still gets a board', () => {
  const p = post({ kind: 'meetings', category: 'SPECIFIC_DAYS', series: [], poster: null,
    occurrences: ['06:00', '12:30', '18:00', '21:15'].map(time => (
      { ...occurrence(time, '2027-01-04'), time, title: { en: time, ta: 'கூட்டம்' } })) });
  const slides = buildAnnouncementSlides(p, snapshot(p), { ...design, language: 'ta' }, [], () => true);
  assert.deepEqual(slides.find(slide => slide.kind === 'board').units[0].meetings.map(unit => unit.time),
    ['காலை 6:00', 'மதியம் 12:30', 'மாலை 6:00', 'இரவு 9:15']);
});

test('one crowded date continues without dropping or deduplicating simultaneous services', () => {
  const meetings = Array.from({ length: 18 }, (_, i) => ({ title: `Service ${i}`, time: '10:00' }));
  const base = { kind: 'board', title: 'Overview', subtitle: '', eyebrow: '', role: 'overview' };
  const pages = paginateAnnouncement(base, [{ date: 'Sunday', meetings, totalMeetings: 18 }],
    slide => slide.units.reduce((count, unit) => count + unit.meetings.length, 0) <= 3);
  assert.deepEqual(pages.flatMap(page => page.units.flatMap(unit => unit.meetings)), meetings);
  assert.ok(pages.some(page => page.units.some(unit => unit.continued)));
  assert.ok(pages.some(page => page.units.some(unit => unit.continues)));
  assert.ok(pages.every(page => page.units.every(unit => unit.totalMeetings === 18)));
});

test('date tiles show a badge per date, the cancelled wording and no changed label', () => {
  const previous = global.document;
  class Element {
    children = []; dataset = {}; style = {}; className = ''; textContent = '';
    classList = { add: (...names) => { this.className += ` ${names.join(' ')}`; } };
    append(...children) { this.children.push(...children); }
  }
  const words = element => [element.textContent, ...element.children.map(words)].filter(Boolean).join('|');
  global.document = { createElement: () => new Element() };
  try {
    const slide = { kind: 'board', title: 'Week', subtitle: '', eyebrow: 'Overview', role: 'overview', units: [
      { date: 'Monday, 4 January', day: '4', weekday: 'Mon', meetings: [{ time: '6 AM', title: 'One', changed: true }, { time: '7 AM', title: 'Two', cancelled: true }] },
    ] };
    const sheet = createAnnouncementSheet(slide, design, 1, 3);
    const [badge, meetings] = sheet.children[1].children[0].children;
    assert.equal(words(badge), '4|Mon');
    assert.equal(words(meetings), '6 AM|One|7 AM|Two|CANCELLED');
    const tamil = createAnnouncementSheet(slide, { ...design, language: 'ta' }, 1, 3);
    assert.match(words(tamil), /Two\|நடைபெறாது \(இல்லை\)/);
  } finally {
    if (previous === undefined) delete global.document; else global.document = previous;
  }
});

test('Tamil weekly headings use the original localized presentation labels', () => {
  const p = post({ kind: 'weekly', title: { en: 'Week', ta: 'வாரம்' }, category: 'WEEKLY_SCHEDULE',
    week: { from: '2027-01-04', to: '2027-01-10' }, occurrences: [{ ...occurrence('Meeting', '2027-01-04'), title: { en: 'Meeting', ta: 'கூட்டம்' } }] });
  const slides = buildAnnouncementSlides(p, snapshot(p), { ...design, language: 'ta' }, [], () => true);
  assert.equal(slides[0].eyebrow, 'தொடக்கம்');
  assert.equal(slides.find(slide => slide.kind === 'board').title, 'வாரம்');
  assert.equal(slides.find(slide => slide.kind === 'board').eyebrow, 'கண்ணோட்டம்');
});

test('a missing post title does not block available Tamil meetings or invent a translation', () => {
  const tamil = 'கூட்ட விவரம்';
  const p = post({ kind: 'weekly', title: { en: 'Announcement', ta: null }, category: 'WEEKLY_SCHEDULE',
    week: { from: '2027-01-04', to: '2027-01-10' },
    occurrences: [{ ...occurrence('English', '2027-01-04'), title: { en: 'English', ta: tamil } }] });
  const slides = buildAnnouncementSlides(p, snapshot(p), { ...design, language: 'ta' }, [], () => true);
  assert.equal(slides[0].title, 'இந்த வார ஆராதனை ஒழுங்குகள்');
  assert.ok(slides.some(slide => slide.units.some(unit => unit.meetings?.some(meeting => meeting.title === tamil))));
  assert.equal(p.title.ta, null);
  p.occurrences[0].title.ta = null;
  assert.throws(() => buildAnnouncementSlides(p, snapshot(p), { ...design, language: 'ta' }, [], () => true), /missing in the selected language/);
});

test('text continuations retain exact source whitespace and reject indivisible content', () => {
  const base = { kind: 'text', title: 'Details', subtitle: '', eyebrow: '', role: 'details' };
  const text = 'First  paragraph\n\nSecond paragraph with several words and deliberate\nline breaks.\n';
  const pages = paginateAnnouncement(base, [{ text }], slide => slide.units.reduce((n, unit) => n + unit.text.length, 0) <= 30);
  assert.equal(pages.flatMap(page => page.units.map(unit => unit.text)).join(''), text);
  assert.throws(() => paginateAnnouncement(base, [{ text: 'Indivisible' }], () => false), /cannot fit/);
});

test('gallery preserves image order, requires every version and separates long image captions', () => {
  const p = post({ kind: 'gallery', category: 'IMAGE', title: local('Long gallery title '.repeat(12)),
    images: ['first', 'second'].map(assetId => ({ assetId, binaryVersion: '1', caption: local(`Public caption ${assetId}`), alt: local(assetId) })) });
  const data = snapshot(p);
  data.assets = p.images.map((image, i) => ({
    id: image.assetId, binaryVersion: '1', contentType: 'image/png', sizeBytes: 1,
    sha256: String(i + 1).repeat(64), width: i ? 1600 : 900, height: i ? 900 : 1200,
  }));
  assert.throws(() => buildAnnouncementSlides(p, data, design, [data.assets[0].sha256], () => true), /required image/);
  const slides = buildAnnouncementSlides(p, data, design, data.assets.map(asset => asset.sha256),
    slide => slide.kind !== 'image' || slide.caption.length < 60);
  assert.deepEqual(slides.filter(slide => slide.kind === 'image').map(slide => slide.imageDigest), data.assets.map(asset => asset.sha256));
  assert.ok(slides.some(slide => slide.units.some(unit => unit.text === 'Public caption second')));
  assert.ok(slides.some(slide => slide.units.some(unit => unit.text?.startsWith('Long gallery title '))));
});

test('empty meeting sets and incomplete selected-language facts cannot become ready slides', () => {
  const p = post({ kind: 'meetings', category: 'SPECIFIC_DAYS', occurrences: [], series: [], poster: null });
  assert.throws(() => buildAnnouncementSlides(p, snapshot(p), design, [], () => true), /No visible meetings/);
  p.occurrences.push(occurrence('Meeting', '2027-01-04'));
  p.occurrences[0].details = { en: null, ta: 'தமிழ் விவரம்' };
  assert.throws(() => buildAnnouncementSlides(p, snapshot(p), design, [], () => true), /unavailable in this language/);
});

test('recurring Next remains website supplied and dated, with cancellations kept separate', () => {
  const a = { ...occurrence('Cancelled meeting', '2027-01-04'), seriesId: 'series', cancelled: true };
  const b = { ...occurrence('Next meeting', '2027-01-08'), seriesId: 'series' };
  const p = post({ kind: 'meetings', category: 'SPECIFIC_DAYS', occurrences: [a, b], poster: null,
    series: [{ id: 'series', title: local('Series'), pattern: local('Website pattern'), from: '2027-01-01', to: '2027-01-10', nextOccurrenceId: b.id }] });
  const slides = buildAnnouncementSlides(p, snapshot(p), design, [], () => true);
  assert.ok(slides.some(slide => slide.units.some(unit => unit.text?.includes('Website Next (2027-01-01)'))));
  assert.equal(slides.find(slide => slide.role === 'changes').units[0].cancelled, true);
  p.series[0].nextOccurrenceId = null;
  assert.ok(buildAnnouncementSlides(p, snapshot(p), design, [], () => true)
    .some(slide => slide.units.some(unit => unit.text === 'No next occurrence supplied by the website.')));
});

test('prepared Live payload validates indices, rejects cycles and detaches mutable slide inputs', () => {
  const p = post({ body: { en: { v: 1, blocks: [{ t: 'p', spans: [{ text: 'Original' }] }] }, ta: null } });
  const value = { sourceId: 'site', branchId: 'branch', branchName: 'Branch', postId: p.id, revision: p.revision,
    title: 'Announcement', slides: buildAnnouncementSlides(p, snapshot(p), design, [], () => true), index: 0, design };
  const frozen = parseAnnouncementLive(value);
  value.slides[0].units[0].text = 'Changed';
  assert.equal(frozen.slides[0].units[0].text, 'Original');
  assert.throws(() => parseAnnouncementLive({ ...value, index: 99 }), /selection/);
  const cyclic = { ...value }; cyclic.slides = [cyclic];
  assert.throws(() => parseAnnouncementLive(cyclic), /Invalid announcement presentation/);
});
