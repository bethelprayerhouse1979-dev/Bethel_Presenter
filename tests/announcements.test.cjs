'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { loadModules } = require('./stub-electron.cjs');

const key = `bph1.${'a'.repeat(22)}.${'b'.repeat(43)}`;
const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const item = (number, extra = {}) => ({ id: id(number), titleEn: `Fictional notice ${number}`, titleTa: 'கற்பனை அறிவிப்பு', bodyEn: 'Example details.', bodyTa: null,
  showFrom: null, showUntil: null, eventStartsOn: '2027-01-03', eventEndsOn: null, eventStartTime: '09:30', eventEndTime: '11:00',
  venueEn: 'Main hall', venueTa: null, allBranches: false, ...extra });
const snapshot = (announcements, extra = {}) => ({ format: 'bethel-presenter-announcements', version: 1, branchId: id(900), branchName: 'Example branch', announcements, ...extra });

async function website(t) {
  const site = { requests: [], reply: (response) => { response.writeHead(404); response.end(); } };
  const server = http.createServer((request, response) => { site.requests.push({ url: request.url, key: request.headers.authorization }); site.reply(response); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  site.origin = `http://127.0.0.1:${server.address().port}`;
  site.json = (value) => { site.reply = (response) => { response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); response.end(JSON.stringify(value)); }; };
  site.status = (status) => { site.reply = (response) => { response.writeHead(status); response.end('{}'); }; };
  site.close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
  return site;
}

test('announcements sync with the branch key, report changes and work offline', async (t) => {
  const main = loadModules(t, ['branchKey', 'announcements']);
  const site = await website(t);
  assert.deepEqual(await main.getAnnouncements(), { syncedAt: null, branchName: null, announcements: [] });
  await assert.rejects(main.syncAnnouncements(), /website address/);
  await main.saveWebsiteEndpoint(site.origin);
  await assert.rejects(main.syncAnnouncements(), /branch key/);
  await main.saveBranchKey(key);
  assert.equal(site.requests.length, 0);

  site.json(snapshot([item(1), item(2)]));
  const first = await main.syncAnnouncements();
  assert.deepEqual([first.added, first.changed, first.removed], [2, 0, 0]);
  assert.deepEqual(site.requests, [{ url: '/api/presenter/v1/announcements/snapshot', key: `Bearer ${key}` }]);
  site.json(snapshot([item(2, { venueEn: 'Garden' }), item(3)]));
  const second = await main.syncAnnouncements();
  assert.deepEqual([second.added, second.changed, second.removed], [1, 1, 1]);
  const again = await main.syncAnnouncements();
  assert.deepEqual([again.added, again.changed, again.removed], [0, 0, 0]);

  await site.close();
  await assert.rejects(main.syncAnnouncements(), /could not be reached.*were kept/);
  const saved = await main.getAnnouncements();
  assert.deepEqual([saved.branchName, saved.announcements.map((entry) => entry.titleEn)], ['Example branch', ['Fictional notice 2', 'Fictional notice 3']]);
  assert.deepEqual(fs.readdirSync(path.join(main.userData, 'announcements')), ['library.json']);
  assert.equal(fs.readFileSync(path.join(main.userData, 'announcements', 'library.json'), 'utf8').includes(key), false);
});

test('a failed or invalid sync never replaces the saved announcements', async (t) => {
  const main = loadModules(t, ['branchKey', 'announcements']);
  const site = await website(t);
  await main.saveWebsiteEndpoint(site.origin);
  await main.saveBranchKey(key);
  site.json(snapshot([item(1)]));
  await main.syncAnnouncements();
  const before = await main.getAnnouncements();
  for (const [status, reason] of [[401, /rejected or revoked/], [404, /does not offer announcements/], [503, /HTTP 503/]]) {
    site.status(status);
    await assert.rejects(main.syncAnnouncements(), reason);
  }
  const bad = [snapshot([item(1), item(1)]), snapshot([item(1)], { version: 2 }), snapshot([item(1, { titleEn: null, titleTa: null })]), snapshot([item(1, { eventStartsOn: '2027-02-30' })]),
    snapshot([item(1, { eventStartTime: '25:00' })]), snapshot([item(1, { extra: true })]), snapshot([item(1, { bodyEn: 'x'.repeat(20_001) })]), snapshot([item(1)], { branchId: 'none' }),
    snapshot(Array.from({ length: 501 }, (_entry, index) => item(index)))];
  for (const value of bad) { site.json(value); await assert.rejects(main.syncAnnouncements(), /cannot use.*were kept/); }
  site.reply = (response) => { response.writeHead(200, { 'Content-Type': 'text/html' }); response.end('<html>'); };
  await assert.rejects(main.syncAnnouncements(), /cannot use/);
  site.reply = (response) => { response.writeHead(302, { Location: 'http://127.0.0.1:9/' }); response.end(); };
  await assert.rejects(main.syncAnnouncements(), /could not be reached/);
  assert.deepEqual(await main.getAnnouncements(), before);

  fs.writeFileSync(path.join(main.userData, 'announcements', 'library.json'), '{');
  await assert.rejects(main.getAnnouncements(), /damaged/);
  site.json(snapshot([item(4)]));
  await main.syncAnnouncements();
  assert.equal((await main.getAnnouncements()).announcements[0].id, id(4));
});

test('announcement slides keep both languages, fall back and split long details', () => {
  const { announcementSlides, announcementTiming } = require('../dist-electron/shared/announcements.js');
  const slides = announcementSlides(item(1), 'both');
  assert.equal(slides.length, 2);
  assert.match(slides[0].text, /^Fictional notice 1\nகற்பனை அறிவிப்பு\nSunday,? 3 January 2027\n9:30 AM – 11:00 AM\nMain hall$/);
  assert.equal(announcementSlides(item(1, { titleTa: null }), 'ta')[0].text.startsWith('Fictional notice 1'), true);
  assert.equal(announcementSlides(item(1), 'en')[0].text.includes('அறிவிப்பு'), false);
  const words = Array.from({ length: 200 }, (_entry, index) => `word${index}`);
  const long = announcementSlides(item(1, { bodyEn: `Short line\n\n${words.join(' ')}` }), 'en').slice(1);
  assert.ok(long.length > 4 && long.every((slide) => slide.text.length <= 220));
  assert.equal(long.map((slide) => slide.text).join(' ').replace(/\s+/g, ' '), `Short line ${words.join(' ')}`);
  assert.equal(announcementTiming(item(1), '2027-01-03'), 'current');
  assert.equal(announcementTiming(item(1), '2027-01-04'), 'past');
  assert.equal(announcementTiming(item(1, { eventEndsOn: '2027-01-05' }), '2027-01-04'), 'current');
  assert.equal(announcementTiming(item(1, { showFrom: '2027-01-02' }), '2027-01-01'), 'upcoming');
});
