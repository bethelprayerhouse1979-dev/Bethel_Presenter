const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const Module = require('node:module');
const { createHash, randomUUID } = require('node:crypto');
const { parseAnnouncementSnapshot, parseAnnouncementDesign, announcementKey, announcementMatchesRange, announcementRangePreset, weeklyAnnouncementOverlaps } = require('../dist-electron/shared/announcements.js');

const localized = (en = null, ta = null) => ({ en, ta });
const post = () => ({
  id: 'post', revision: 'r1', kind: 'text', category: 'ANNOUNCEMENT',
  title: localized('Title'), body: { en: { v: 1, blocks: [{ t: 'p', spans: [{ text: 'First\nSecond', b: true }] }] }, ta: null },
  visibility: { showFrom: '2027-01-01', showThrough: '2027-01-05', expiresAt: '2027-01-05T18:30:00.000Z' },
});
const snapshot = () => ({
  format: 'bethel-presenter-announcements', version: 2, sourceId: 'site', snapshotId: 'one',
  generatedAt: '2026-12-28T08:30:00.000Z', branchId: 'branch', branchName: 'Branch',
  timezone: 'Asia/Kolkata', asOfDate: '2026-12-28', complete: true, itemCount: 1,
  announcements: [post()], assets: [],
});
const copy = value => structuredClone(value);
const occurrence = () => ({
  id: 'occ', meetingId: null, seriesId: 'series', date: '2027-01-05', time: '11:00',
  durationMinutes: 60, title: localized('Meeting'), details: localized(), venue: localized(),
  cancelled: false, changed: false, onlineUrl: null, venueMapUrl: null,
});

test('local range filtering separates supplied dates, general posts and unavailable meetings', () => {
  const value = snapshot();
  value.announcements = [
    post(),
    {
      ...post(), id: 'weekly-a', kind: 'weekly', category: 'WEEKLY_SCHEDULE',
      week: { from: '2027-01-04', to: '2027-01-10' },
      occurrences: [{ ...occurrence(), id: 'a-mon', date: '2027-01-04' }, { ...occurrence(), id: 'a-wed', date: '2027-01-06', cancelled: true }],
    },
    {
      ...post(), id: 'weekly-b', kind: 'weekly', category: 'WEEKLY_SCHEDULE',
      week: { from: '2027-01-06', to: '2027-01-12' },
      occurrences: [{ ...occurrence(), id: 'b-wed', date: '2027-01-06' }, { ...occurrence(), id: 'b-sat', date: '2027-01-09' }],
    },
    { ...post(), id: 'empty-weekly', kind: 'weekly', category: 'WEEKLY_SCHEDULE', week: { from: '2027-01-01', to: '2027-01-07' }, occurrences: [] },
  ];
  value.itemCount = value.announcements.length;
  assert.equal(announcementMatchesRange(value.announcements[0], { from: '2027-01-01', to: '2027-01-31' }), true);
  assert.equal(announcementMatchesRange(value.announcements[1], { from: '2027-01-05', to: '2027-01-05' }), false);
  assert.equal(announcementMatchesRange(value.announcements[1], { from: '2027-01-04', to: '2027-01-06' }), true);
  assert.equal(announcementMatchesRange(value.announcements[3], { from: '2027-01-01', to: '2027-01-31' }), true);
  const overlaps = weeklyAnnouncementOverlaps(parseAnnouncementSnapshot(value), { from: '2027-01-01', to: '2027-01-31' });
  assert.equal(overlaps.length, 3);
  const weeklyOverlap = overlaps.find((entry) => entry.leftId === 'weekly-a' && entry.rightId === 'weekly-b');
  assert.deepEqual(weeklyOverlap.sharedDates, ['2027-01-06']);
  assert.equal(weeklyOverlap.from, '2027-01-06');
  assert.equal(weeklyOverlap.to, '2027-01-10');
  const narrow = weeklyAnnouncementOverlaps(parseAnnouncementSnapshot(value), { from: '2027-01-08', to: '2027-01-09' });
  assert.equal(narrow.length, 1);
  assert.deepEqual(narrow[0].sharedDates, []);
  assert.throws(() => announcementMatchesRange(value.announcements[0], { from: '2027-01-31', to: '2027-01-01' }), /invalid/i);
  assert.throws(() => weeklyAnnouncementOverlaps({ ...value, announcements: [] }, { from: '2027-01-31', to: '2027-01-01' }), /invalid/i);
});

test('local range shortcuts use inclusive calendar days across month and year boundaries', () => {
  assert.deepEqual(announcementRangePreset('2026-12-23', 'week'), { from: '2026-12-20', to: '2026-12-27' });
  assert.deepEqual(announcementRangePreset('2026-12-27', 'ten'), { from: '2026-12-27', to: '2027-01-05' });
  assert.throws(() => announcementRangePreset('2027-02-29', 'week'), /valid start/i);
  assert.throws(() => announcementRangePreset('9999-12-31', 'ten'), /supported calendar/i);
});

test('strict snapshot preserves rich text and checks expiry and identity', () => {
  const value = snapshot();
  assert.deepEqual(parseAnnouncementSnapshot(value), value);
  assert.equal(announcementKey(value, 'post'), JSON.stringify(['site', 'branch', 'post']));
  for (const change of [
    v => { v.complete = false; },
    v => { v.itemCount = 0; },
    v => { v.announcements[0].category = 'PRAYER_REQUEST'; },
    v => { v.asOfDate = '2026-12-29'; },
    v => { v.announcements[0].visibility.expiresAt = '2027-01-06T00:00:00.000Z'; },
    v => { v.announcements[0].visibility.showThrough = '2027-02-29'; },
    v => { v.announcements[0].body.en.blocks[0].unexpected = true; },
    v => { v.announcements.push(copy(v.announcements[0])); v.itemCount++; },
  ]) {
    const invalid = copy(value); change(invalid); assert.throws(() => parseAnnouncementSnapshot(invalid));
  }
  const nonexpiring = copy(value);
  nonexpiring.announcements[0].visibility.showThrough = null;
  nonexpiring.announcements[0].visibility.expiresAt = null;
  assert.doesNotThrow(() => parseAnnouncementSnapshot(nonexpiring));
  const midnight = copy(value);
  midnight.generatedAt = '2026-12-28T18:30:00.000Z';
  midnight.asOfDate = '2026-12-29';
  assert.doesNotThrow(() => parseAnnouncementSnapshot(midnight));
  midnight.asOfDate = '2026-12-28';
  assert.throws(() => parseAnnouncementSnapshot(midnight));
});

test('series next, image references, and strict variants are validated', () => {
  const value = snapshot();
  const p = value.announcements[0];
  p.kind = 'meetings'; p.category = 'SPECIFIC_DAYS'; p.occurrences = [occurrence()];
  p.series = [{ id: 'series', title: localized('Series'), pattern: null, from: '2027-01-01', to: '2027-01-10', nextOccurrenceId: 'occ' }];
  p.poster = null;
  assert.doesNotThrow(() => parseAnnouncementSnapshot(value));
  const cancelled = copy(value); cancelled.announcements[0].occurrences[0].cancelled = true;
  assert.throws(() => parseAnnouncementSnapshot(cancelled));
  const badRef = copy(value); badRef.announcements[0].body.en.blocks.push({ t: 'img', imageId: 'missing' });
  assert.throws(() => parseAnnouncementSnapshot(badRef));
  const badVariant = copy(value); badVariant.announcements[0].week = { from: '2027-01-01', to: '2027-01-02' };
  assert.throws(() => parseAnnouncementSnapshot(badVariant));
  const wrongCategory = copy(value); wrongCategory.announcements[0].category = 'ANNOUNCEMENT';
  assert.throws(() => parseAnnouncementSnapshot(wrongCategory));
  const weekly = snapshot();
  weekly.announcements[0] = { ...weekly.announcements[0], kind: 'weekly', category: 'WEEKLY_SCHEDULE', week: { from: '2027-01-01', to: '2027-01-07' }, occurrences: [occurrence()] };
  assert.doesNotThrow(() => parseAnnouncementSnapshot(weekly));
  weekly.announcements[0].category = 'SPECIFIC_DAYS';
  assert.throws(() => parseAnnouncementSnapshot(weekly));
  const gallery = snapshot();
  gallery.assets = [{ id: 'image', binaryVersion: '1', contentType: 'image/png', sizeBytes: 1, sha256: 'a'.repeat(64), width: 1, height: 1 }];
  gallery.announcements[0] = { ...gallery.announcements[0], kind: 'gallery', category: 'IMAGE', images: [{ assetId: 'image', binaryVersion: '1', caption: localized(), alt: localized() }] };
  assert.doesNotThrow(() => parseAnnouncementSnapshot(gallery));
  gallery.announcements[0].category = 'VERSE';
  assert.throws(() => parseAnnouncementSnapshot(gallery));
  assert.throws(() => parseAnnouncementDesign({ language: 'en', theme: 'cream', ratio: 'wide', style: 'large', flow: 'guided', poster: true, captions: true, extra: true }));
});

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64');
const imageAsset = (id, bytes) => ({ id, binaryVersion: '1', contentType: 'image/png', sizeBytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), width: 1, height: 1 });

function loadAnnouncements(root, branchKey) {
  const oldLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (parent?.filename.endsWith(`${path.sep}announcements.cjs`) && request === 'electron') return {
      app: { getPath: () => root }, nativeImage: { createFromBuffer: () => ({ isEmpty: () => false, getSize: () => ({ width: 1, height: 1 }) }) },
    };
    if (parent?.filename.endsWith(`${path.sep}announcements.cjs`) && request === './branchKey.cjs') return {
      websiteEndpoint: async () => 'https://example.invalid', getBranchKey: async () => branchKey(),
    };
    return oldLoad.call(this, request, parent, isMain);
  };
  try {
    delete require.cache[require.resolve('../dist-electron/electron/announcements.cjs')];
    return require('../dist-electron/electron/announcements.cjs');
  } finally { Module._load = oldLoad; }
}

test('stage and apply preserve authority on change, failures, withdrawal and protected cleanup', async () => {
  const root = path.join(__dirname, `announcement-test-${randomUUID()}`);
  const oldFetch = global.fetch;
  let key = 'key-one', remote = snapshot(), reject = false, rejectAsset = 0, assetRequests = 0, snapshotGate = null;
  const asset = imageAsset('image', png), digest = asset.sha256;
  const api = loadAnnouncements(root, () => key);
  global.fetch = async (url) => {
    if (reject) return new Response('', { status: 401 });
    if (String(url).includes('/assets/')) {
      assetRequests++;
      if (rejectAsset) return new Response('', { status: rejectAsset });
      if (String(url).includes('/missing/')) return new Response('', { status: 404 });
      return new Response(png, { headers: { 'content-type': 'image/png' } });
    }
    if (snapshotGate) await snapshotGate;
    return new Response(JSON.stringify(remote), { headers: { 'content-type': 'application/json' } });
  };
  const fetchSelected = async (progress) => api.downloadAnnouncementImages((await api.planAnnouncementDownload(['post'])).token, progress);
  try {
    remote.assets = [asset];
    remote.announcements[0].body.en.blocks.push({ t: 'img', imageId: 'image' });
    let stage = await api.stageAnnouncements();
    remote.announcements[0].revision = 'changed';
    await assert.rejects(api.applyAnnouncements(stage.token, false), /changed since review/);
    assert.equal((await api.getAnnouncements()).snapshot, null);
    stage = await api.stageAnnouncements();
    const applied = await api.applyAnnouncements(stage.token, false);
    assert.deepEqual(applied.library.availableDigests, []);
    assert.equal(assetRequests, 0);
    assert.equal((await fetchSelected()).downloaded, 1);
    assert.ok(await api.resolveAnnouncementAsset(digest));
    let releaseCheck, timer;
    snapshotGate = new Promise(resolve => { releaseCheck = resolve; });
    const checking = api.stageAnnouncements();
    try {
      assert.ok(await Promise.race([api.resolveAnnouncementAsset(digest), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Frozen image was blocked behind website activity.')), 5000);
      })]));
    } finally {
      clearTimeout(timer);
      releaseCheck();
      await checking;
      snapshotGate = null;
    }
    remote.snapshotId = 'partial';
    remote.assets.push({ ...asset, id: 'missing', sha256: 'a'.repeat(64) });
    remote.announcements[0].body.en.blocks.push({ t: 'img', imageId: 'missing' });
    stage = await api.stageAnnouncements();
    await api.applyAnnouncements(stage.token, false);
    const progress = [];
    const partial = await fetchSelected(message => progress.push(message));
    assert.equal(partial.failures[0].assetId, 'missing');
    assert.match(partial.failures[0].message, /expired/);
    assert.deepEqual(partial.library.availableDigests, [digest]);
    assert.deepEqual(progress, ['Downloading image 1 of 1…']);
    for (const status of [401, 403]) {
      rejectAsset = status;
      await assert.rejects(fetchSelected(), /rejected or revoked/);
      assert.equal((await api.getAnnouncements()).snapshot.snapshotId, 'partial');
      assert.ok(await api.resolveAnnouncementAsset(digest));
      rejectAsset = 0;
    }
    remote = { ...snapshot(), snapshotId: 'empty', itemCount: 0, announcements: [], assets: [] };
    stage = await api.stageAnnouncements();
    await assert.rejects(api.applyAnnouncements(stage.token, false), /review is no longer valid|Confirm/);
    const empty = await api.applyAnnouncements(stage.token, true);
    assert.deepEqual(empty.library.snapshot.announcements, []);
    await api.cleanupAnnouncementAssets([digest]);
    assert.ok(await api.resolveAnnouncementAsset(digest));
    await api.cleanupAnnouncementAssets([]);
    assert.equal(await api.resolveAnnouncementAsset(digest), null);
    stage = await api.stageAnnouncements();
    key = 'key-two';
    await assert.rejects(api.applyAnnouncements(stage.token, true), /connection changed/i);
    assert.equal((await api.getAnnouncements()).connectionMatches, false);
    reject = true;
    await assert.rejects(api.stageAnnouncements(), /rejected or revoked/);
    assert.deepEqual((await api.getAnnouncements()).snapshot.announcements, []);
  } finally {
    global.fetch = oldFetch;
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('selective download enforces the cache limit without removing protected, offline, preview or selected images', async () => {
  const root = path.join(__dirname, `announcement-test-${randomUUID()}`);
  const cache = path.join(root, 'announcements-v2', 'assets');
  const oldFetch = global.fetch, limit = 500 * 1024 * 1024;
  const images = Object.fromEntries(['a', 'b', 'c'].map(id => [id, Buffer.concat([png, Buffer.from(id)])]));
  const assets = Object.fromEntries(Object.entries(images).map(([id, bytes]) => [id, imageAsset(id, bytes)]));
  const size = assets.a.sizeBytes, filler = 'f'.repeat(64);
  let remote = snapshot(), mode = 'ok', gate = null;
  const requested = [];
  remote.assets = Object.values(assets);
  remote.announcements = ['a', 'b', 'c'].map(id => {
    const value = { ...post(), id };
    value.body.en.blocks.push({ t: 'img', imageId: id });
    return value;
  });

  remote.itemCount = 3;
  const api = loadAnnouncements(root, () => 'key');
  global.fetch = async (url) => {
    const match = /\/assets\/(\w+)\//.exec(String(url));
    if (!match) return new Response(JSON.stringify(remote), { headers: { 'content-type': 'application/json' } });
    requested.push(match[1]);
    if (gate) await gate;
    if (mode === 'expired') return new Response('', { status: 409 });
    const body = mode === 'interrupted' ? new ReadableStream({ start(controller) { controller.error(new TypeError('terminated')); } }) : images[match[1]];
    return new Response(body, { headers: { 'content-type': 'image/png' } });
  };
  const present = async () => (await fs.readdir(cache)).map(name => name === filler ? 'filler' : Object.keys(assets).find(id => assets[id].sha256 === name) ?? name).sort();
  const fill = async (bytes) => { const handle = await fs.open(path.join(cache, filler), 'w'); try { await handle.truncate(bytes); } finally { await handle.close(); } };
  const fetchPost = async (id) => api.downloadAnnouncementImages((await api.planAnnouncementDownload([id])).token);
  const keyOf = (id) => announcementKey(remote, id);
  try {
    const stage = await api.stageAnnouncements();
    await api.applyAnnouncements(stage.token, false);
    assert.deepEqual(requested, []);

    for (const [failure, message] of [['interrupted', /interrupted/], ['expired', /expired/]]) {
      mode = failure;
      const result = await fetchPost('a');
      assert.equal(result.downloaded, 0);
      assert.match(result.failures[0].message, message);
      assert.deepEqual(await fs.readdir(cache).catch(() => []), []);
    }
    mode = 'ok';
    await assert.rejects(api.setAnnouncementOffline(keyOf('a'), true), /Download every image/);

    let release;
    gate = new Promise(resolve => { release = resolve; });
    const plan = await api.planAnnouncementDownload(['a']);
    assert.equal(plan.downloadBytes, size);
    const running = api.downloadAnnouncementImages(plan.token);
    assert.equal((await api.getAnnouncements()).availableDigests.length, 0);
    await assert.rejects(api.stageAnnouncements(), /downloading/);
    await assert.rejects(api.cleanupAnnouncementAssets([]), /downloading/);
    release();
    assert.equal((await running).downloaded, 1);
    gate = null;
    await api.setAnnouncementOffline(keyOf('a'), true);

    await fill(limit - size);
    api.setAnnouncementProtection(() => [filler]);
    const full = await api.planAnnouncementDownload(['b']);
    assert.equal(full.fits, false);
    assert.equal(full.token, null);
    assert.equal(full.removeCount, 0);
    assert.match(full.reason, /does not fit/);
    assert.deepEqual(await present(), ['a', 'filler']);

    api.setAnnouncementProtection(() => []);
    mode = 'interrupted';
    assert.equal((await fetchPost('b')).downloaded, 0);
    assert.deepEqual(await present(), ['a', 'filler']);
    mode = 'ok';
    assert.equal((await fetchPost('b')).downloaded, 1);
    assert.deepEqual(await present(), ['a', 'b']);

    await fill(limit - 2 * size);
    api.setAnnouncementProtection(() => [filler]);
    assert.equal((await fetchPost('c')).downloaded, 1);
    assert.deepEqual(await present(), ['a', 'c', 'filler']);
    api.setAnnouncementPreview('c');
    assert.equal((await api.planAnnouncementDownload(['b'])).fits, false);
    api.setAnnouncementPreview('');
    assert.equal((await api.planAnnouncementDownload(['b'])).removeCount, 1);
    assert.equal((await api.planAnnouncementDownload(['b', 'c'])).fits, false);

    api.setAnnouncementProtection(() => []);
    await fs.rm(path.join(cache, filler));
    remote = { ...snapshot(), snapshotId: 'empty', itemCount: 0, announcements: [], assets: [] };
    await api.applyAnnouncements((await api.stageAnnouncements()).token, true);
    const cleaned = await api.cleanupAnnouncementAssets([]);
    assert.deepEqual(await present(), ['a']);
    assert.equal(cleaned.offline[0].listed, false);
    const offlineFile = path.join(root, 'announcements-v2', 'offline.json'), saved = await fs.readFile(offlineFile, 'utf8');
    await fs.writeFile(offlineFile, '{');
    await assert.rejects(api.cleanupAnnouncementAssets([]), /offline announcement list is invalid/);
    assert.deepEqual(await present(), ['a']);
    await fs.writeFile(offlineFile, saved);
    await api.setAnnouncementOffline(cleaned.offline[0].key, false);
    await api.cleanupAnnouncementAssets([]);
    assert.deepEqual(await present(), []);
  } finally {
    global.fetch = oldFetch;
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('session-only storage clears managed images and offline marks on close and after interrupted shutdown', async () => {
  const root = path.join(__dirname, `announcement-test-${randomUUID()}`);
  const folder = path.join(root, 'announcements-v2'), cache = path.join(folder, 'assets');
  const digest = 'a'.repeat(64), other = 'b'.repeat(64), temporary = `download-${randomUUID()}.tmp`;
  const offlinePath = path.join(folder, 'offline.json');
  const marks = JSON.stringify({ version: 1, posts: { post: { title: 'Post', digests: [digest] } } });
  try {
    await fs.mkdir(cache, { recursive: true });
    await fs.writeFile(path.join(cache, digest), 'cached');
    await fs.writeFile(path.join(cache, temporary), 'temporary');
    await fs.writeFile(path.join(cache, 'keep.txt'), 'unrelated');
    await fs.writeFile(path.join(folder, 'other-data.txt'), 'unrelated');
    await fs.writeFile(offlinePath, marks);
    let api = loadAnnouncements(root, () => 'key');
    assert.equal((await api.getAnnouncements()).cacheMode, 'persistent');
    await api.initializeAnnouncementCache();
    assert.equal(await fs.readFile(path.join(cache, digest), 'utf8'), 'cached');
    await assert.rejects(api.setAnnouncementCacheMode('invalid'), /Invalid announcement image storage/);
    await api.setAnnouncementCacheMode('session');
    api.setAnnouncementProtection(() => [digest]);
    await api.cleanupAnnouncementAssets([digest]);
    assert.equal(await fs.readFile(path.join(cache, digest), 'utf8'), 'cached');
    assert.equal((await api.getAnnouncements()).offline.length, 1);
    await api.finishAnnouncementSession();
    assert.deepEqual(await fs.readdir(cache), ['keep.txt']);
    assert.deepEqual(JSON.parse(await fs.readFile(offlinePath, 'utf8')).posts, {});
    assert.equal(await fs.readFile(path.join(folder, 'other-data.txt'), 'utf8'), 'unrelated');

    await fs.writeFile(path.join(cache, other), 'left after interruption');
    await fs.writeFile(offlinePath, marks);
    api = loadAnnouncements(root, () => 'key');
    assert.equal((await api.getAnnouncements()).cacheMode, 'session');
    await api.initializeAnnouncementCache();
    assert.deepEqual(await fs.readdir(cache), ['keep.txt']);
    assert.deepEqual((await api.getAnnouncements()).offline, []);
    await api.setAnnouncementCacheMode('persistent');
    await fs.writeFile(path.join(cache, other), 'keep');
    await api.finishAnnouncementSession();
    api = loadAnnouncements(root, () => 'key');
    await api.initializeAnnouncementCache();
    assert.equal(await fs.readFile(path.join(cache, other), 'utf8'), 'keep');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('session cleanup reports invalid offline data and retries after it is repaired', async () => {
  const root = path.join(__dirname, `announcement-test-${randomUUID()}`);
  const folder = path.join(root, 'announcements-v2'), cache = path.join(folder, 'assets');
  const digest = 'c'.repeat(64);
  try {
    await fs.mkdir(cache, { recursive: true });
    const api = loadAnnouncements(root, () => 'key');
    await api.setAnnouncementCacheMode('session');
    await fs.writeFile(path.join(cache, digest), 'cached');
    await fs.writeFile(path.join(folder, 'offline.json'), '{');
    await assert.rejects(api.initializeAnnouncementCache(), /offline announcement list is invalid/);
    assert.equal(await fs.readFile(path.join(cache, digest), 'utf8'), 'cached');
    await fs.writeFile(path.join(folder, 'offline.json'), JSON.stringify({ version: 1, posts: {} }));
    await api.initializeAnnouncementCache();
    await assert.rejects(fs.stat(path.join(cache, digest)), { code: 'ENOENT' });
    await fs.writeFile(path.join(folder, 'cache-mode.json'), '{');
    await assert.rejects(api.initializeAnnouncementCache(), /storage setting could not be read/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('closing cancels an active announcement download before session cleanup', async () => {
  const root = path.join(__dirname, `announcement-test-${randomUUID()}`);
  const oldFetch = global.fetch;
  const api = loadAnnouncements(root, () => 'key');
  const remote = snapshot(), asset = imageAsset('image', png);
  remote.assets = [asset];
  remote.announcements[0].body.en.blocks.push({ t: 'img', imageId: 'image' });
  let started;
  const waiting = new Promise(resolve => { started = resolve; });
  global.fetch = async (url, options) => {
    if (!String(url).includes('/assets/')) return new Response(JSON.stringify(remote), { headers: { 'content-type': 'application/json' } });
    return new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      started();
    });
  };
  try {
    await api.setAnnouncementCacheMode('session');
    await api.applyAnnouncements((await api.stageAnnouncements()).token, false);
    const plan = await api.planAnnouncementDownload(['post']);
    const download = api.downloadAnnouncementImages(plan.token);
    const failed = assert.rejects(download, /closing/);
    await waiting;
    await api.finishAnnouncementSession();
    await failed;
    assert.deepEqual((await api.getAnnouncements()).availableDigests, []);
  } finally {
    global.fetch = oldFetch;
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('closing cancels an active website check before session cleanup', async () => {
  const root = path.join(__dirname, `announcement-test-${randomUUID()}`);
  const oldFetch = global.fetch, digest = 'd'.repeat(64);
  const cache = path.join(root, 'announcements-v2', 'assets');
  const api = loadAnnouncements(root, () => 'key');
  let started;
  const waiting = new Promise(resolve => { started = resolve; });
  global.fetch = (url, options) => new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    started();
  });
  try {
    await api.setAnnouncementCacheMode('session');
    await fs.mkdir(cache, { recursive: true });
    await fs.writeFile(path.join(cache, digest), 'cached');
    const failed = assert.rejects(api.stageAnnouncements(), /could not be reached/);
    await waiting;
    await api.finishAnnouncementSession();
    await failed;
    await assert.rejects(fs.stat(path.join(cache, digest)), { code: 'ENOENT' });
  } finally {
    global.fetch = oldFetch;
    await fs.rm(root, { recursive: true, force: true });
  }
});
