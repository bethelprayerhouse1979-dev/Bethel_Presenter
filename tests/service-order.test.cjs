'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { loadModules } = require('./stub-electron.cjs');
const { parseBibleReference } = require('../dist-electron/shared/bibleReference.js');
const { nextServiceItem, parseServiceItems, serviceItemShowing } = require('../dist-electron/shared/serviceOrder.js');

const books = [['Genesis', 'ஆதியாகமம்'], ['Judges', 'நியாயாதிபதிகள்'], ['Psalm', 'சங்கீதம்'], ['Song of Solomon', 'உன்னதப்பாட்டு'], ['John', 'யோவான்'],
  ['1 John', '1 யோவான்'], ['Philippians', 'பிலிப்பியர்'], ['Philemon', 'பிலேமோன்'], ['Jude', 'யூதா']].map((names, index) => ({ number: index + 1, names }));
const first = (text) => { const found = parseBibleReference(text, books)[0]; return found ? [books[found.book - 1].names[0], found.chapter, found.verse, found.endVerse] : null; };

test('typed references are understood in the ways people type them', () => {
  for (const text of ['jn 3 16', 'John 3:16', 'jn3.16', 'JOHN 3 : 16', 'யோவான் 3:16', 'john 3 v 16', 'jn 3,16']) assert.deepEqual(first(text), ['John', 3, 16, null], text);
  assert.deepEqual(first('john 3:16-18'), ['John', 3, 16, 18]);
  assert.deepEqual(first('john 3:16–18'), ['John', 3, 16, 18]);
  assert.deepEqual(first('john 3:16-2'), ['John', 3, 16, null]);
  for (const text of ['1jn 4 8', '1 john 4:8', '1 jn4.8', '1 யோவான் 4:8']) assert.deepEqual(first(text), ['1 John', 4, 8, null], text);
  assert.deepEqual(first('ps 23'), ['Psalm', 23, null, null]);
  assert.deepEqual(first('Psalms 23 1'), ['Psalm', 23, 1, null]);
  assert.deepEqual(first('phil 4 13'), ['Philippians', 4, 13, null]);
  assert.deepEqual(first('phlm 1 6'), ['Philemon', 1, 6, null]);
  assert.deepEqual(first('song of songs 2 1'), ['Song of Solomon', 2, 1, null]);
  assert.deepEqual(parseBibleReference('ju', books).map((item) => item.book), [2, 9]);
  for (const text of ['', '316', 'for god so loved the world', '4 john 1']) assert.equal(first(text), null, text);
});

test('the bundled Bibles find references and words in both languages', async (t) => {
  const bible = loadModules(t, ['bible']);
  await bible.initializeDefaultBibles();
  const library = await bible.getBibleLibrary();
  assert.equal(library.ready, true);
  const reference = await bible.findInBible('jn 3 16-18');
  assert.deepEqual([reference.references[0].primaryReference, reference.references[0].endVerse, reference.matches.length], ['John 3:16-18', 18, 0].map((value, index) =>
    index === 0 ? `${library.editions.find((item) => item.id === library.primaryId).books[42]} 3:16-18` : value));
  const [verse] = (await bible.getBibleVerses(43, 3)).filter((item) => item.number === 16);
  assert.deepEqual([reference.references[0].primary, reference.references[0].secondary], [verse.primary, verse.secondary]);
  assert.deepEqual((await bible.findInBible('jude 5')).references.map((item) => [item.book, item.chapter, item.verse]), [[65, 1, 5]]);
  assert.match((await bible.findInBible('john 99')).message, /no chapter 99/);
  assert.match((await bible.findInBible('john 3 99')).message, /ends at 36/);
  const words = await bible.findInBible('For God so loved, the WORLD');
  assert.deepEqual([words.matches[0].book, words.matches[0].chapter, words.matches[0].verse], [43, 3, 16]);
  const loose = await bible.findInBible('loved world begotten');
  assert.ok(loose.matches.some((item) => item.book === 43 && item.chapter === 3 && item.verse === 16));
  const tamil = [verse.primary, verse.secondary].find((text) => /[\u0b80-\u0bff]/.test(text)).split(/\s+/).slice(0, 3).join(' ');
  assert.ok((await bible.findInBible(tamil)).matches.some((item) => item.book === 43 && item.chapter === 3 && item.verse === 16));
  const many = await bible.findInBible('the');
  assert.equal(many.matches.length, 100);
  assert.ok(many.total > 1000);
  assert.match((await bible.findInBible('zzqqxx')).message, /Nothing found/);
  await assert.rejects(bible.findInBible('a'.repeat(201)), /shorter/);
});

const note = (id) => ({ id, title: `Note ${id}`, kind: 'note' });
const song = (id) => ({ id, title: `Song ${id}`, kind: 'song', songId: `library-${id}` });

test('Next steps over notes, and items on screen are recognised', () => {
  const items = [song('a'), note('b'), song('c'), note('d')];
  assert.equal(nextServiceItem(items, null).id, 'a');
  assert.equal(nextServiceItem(items, 'a').id, 'c');
  assert.equal(nextServiceItem(items, 'c'), null);
  assert.equal(serviceItemShowing(items[0], { status: 'live', song: { id: 'library-a' } }, {}), true);
  assert.equal(serviceItemShowing(items[0], { status: 'blank', song: { id: 'library-a' } }, {}), false);
  const passage = { id: 'p', title: 'John 3:16-18', kind: 'bible', primaryId: 'one', secondaryId: 'two', book: 43, chapter: 3, verse: 16, endVerse: 18 };
  const at = (verse) => ({ status: 'live', bible: { location: { book: 43, chapter: 3, verse } } });
  assert.deepEqual([15, 16, 18, 19].map((verse) => serviceItemShowing(passage, at(verse), {})), [false, true, true, false]);
  assert.throws(() => parseServiceItems([song('a'), song('a')]), /repeats/);
  assert.throws(() => parseServiceItems([{ ...passage, endVerse: 2 }]), /passage/);
  assert.throws(() => parseServiceItems([{ id: 'x', title: 'X', kind: 'shortcut', slot: 'unknown' }]), /shortcut/);
  assert.throws(() => parseServiceItems(Array.from({ length: 501 }, (_, index) => note(String(index)))), /at most 500/);
});

test('the order survives a restart, refuses stale edits and never discards an unreadable file', async (t) => {
  let { getServiceOrder, updateServiceOrder, setServicePosition, userData } = loadModules(t, ['serviceOrder']);
  const saved = await updateServiceOrder([song('a'), note('b'), song('c')], 0);
  assert.equal(saved.revision, 1);
  await assert.rejects(updateServiceOrder([], 0), /changed/);
  await setServicePosition('c');
  await assert.rejects(setServicePosition('missing'), /no longer/);
  const file = path.join(userData, 'service-order.json');
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).current, 'c');
  assert.equal((await updateServiceOrder([note('b'), song('a')], 1)).current, 'b', 'falls back to the closest earlier item');
  const contents = await fs.readFile(file, 'utf8');
  const again = loadModules(t, ['serviceOrder']);
  await fs.writeFile(path.join(again.userData, 'service-order.json'), contents);
  assert.deepEqual((await again.getServiceOrder()).items, (await getServiceOrder()).items);
  const damaged = loadModules(t, ['serviceOrder']);
  await fs.writeFile(path.join(damaged.userData, 'service-order.json'), '{"version":9}');
  const fresh = await damaged.getServiceOrder();
  assert.deepEqual(fresh.items, []);
  const kept = (await fs.readdir(damaged.userData)).find((name) => name.startsWith('service-order.unreadable-'));
  assert.equal(await fs.readFile(path.join(damaged.userData, kept), 'utf8'), '{"version":9}');
  assert.ok(fresh.notice.includes(kept));
});

test('last output is offered after an unexpected end, and only then', async (t) => {
  const state = (status, text) => ({ status, displayId: 7, pending: text ? { kind: 'text', text } : null });
  const start = async (contents) => {
    const api = loadModules(t, ['recovery']);
    if (contents) await fs.writeFile(path.join(api.userData, 'last-output.json'), contents);
    await api.initializeRecovery();
    return { ...api, file: path.join(api.userData, 'last-output.json') };
  };
  const one = await start();
  one.recordOutput(state('blank', null));
  one.recordOutput(state('live', 'Fictional first'));
  for (let index = 0; index < 30; index++) one.recordOutput(state('live', `Fictional ${index}`));
  one.recordOutput(state('stopped', 'Fictional 29'));
  await one.flushRecovery();
  const contents = await fs.readFile(one.file, 'utf8');
  assert.equal(JSON.parse(contents).content.text, 'Fictional 29', 'the newest change is the one kept');
  assert.equal(one.savedOutput(), null);

  const two = await start(contents);
  const offer = two.recoveryOffer([{ id: 7, label: 'Hall projector' }]);
  assert.deepEqual([offer.title, offer.status, offer.screen, offer.screenLabel], ['Fictional 29', 'live', 'connected', 'Hall projector']);
  assert.equal(two.recoveryOffer([]).screen, 'missing');
  two.recordOutput(state('blank', null));
  assert.ok(two.savedOutput(), 'starting an empty output keeps the offer');
  let changes = 0;
  two.observeRecovery(() => { changes++; });
  two.recordOutput(state('live', 'Fictional new'));
  assert.equal(two.savedOutput(), null, 'new content replaces it');
  two.outputLost();
  assert.equal(two.savedOutput().content.text, 'Fictional new');
  two.forgetOutput();
  assert.equal(changes, 3);
  await two.flushRecovery();
  await assert.rejects(fs.access(two.file), 'an intentional Stop leaves nothing behind');

  const old = JSON.stringify({ ...JSON.parse(contents), savedAt: Date.now() - 13 * 60 * 60_000 });
  for (const unusable of [old, '{', JSON.stringify({ ...JSON.parse(contents), content: { kind: 'song', song: {} } })]) {
    const three = await start(unusable);
    await three.flushRecovery();
    assert.equal(three.savedOutput(), null);
  }
});
