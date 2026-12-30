const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

const slots = ['intro', 'prayer', 'announcement', 'communion', 'monthlyPromise', 'yearlyPromise', 'specialNotice', 'outro'];
const addedSlots = ['offering', 'testimonies', 'godsWord', 'dedication'];
const branch = '123e4567-e89b-42d3-a456-426614174000';
const mediaId = '223e4567-e89b-42d3-a456-426614174000';
const extraId = '523e4567-e89b-42d3-a456-426614174000';
const versions = ['323e4567-e89b-42d3-a456-426614174000', '423e4567-e89b-42d3-a456-426614174000'];
const key = `bph1.${'A'.repeat(22)}.${'B'.repeat(43)}`;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64');

function launchOptions(profile) {
  const executablePath = process.env.BETHEL_TEST_EXECUTABLE;
  return {
    ...(executablePath ? { executablePath: path.resolve(executablePath) } : {}),
    args: [...(executablePath ? [] : [process.env.BETHEL_TEST_APP_DIR || path.join(__dirname, '..')]), `--user-data-dir=${profile}`],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined },
  };
}

function fixtureServer() {
  const state = { version: 0, assignment: 'assigned', corrupt: false, overflow: false, truncated: false,
    reject: false, changeAfterDownload: false, includeExtra: false, corruptExtra: false, introExtra: false,
    large: false, ranged: false, ranges: [], badRange: false, revokeAfterFirst: false, manifestVersion: 1 };
  const manifest = (version = state.manifestVersion) => {
    const body = state.large ? Buffer.concat([png, Buffer.alloc(21 * 1024 * 1024)]) : Buffer.from(png);
    const item = { id: mediaId, binaryVersion: versions[state.version], metadataRevision: '1',
      name: 'Fictional.png', contentType: 'image/png', sizeBytes: body.length,
      sha256: createHash('sha256').update(body).digest('hex') };
    const shortcuts = Object.fromEntries(slots.map((slot) => [slot, {
      state: 'not_managed', revision: null, mediaId: null, binaryVersion: null,
    }]));
    const assignedId = state.introExtra ? extraId : mediaId;
    shortcuts.intro = state.assignment === 'assigned'
      ? { state: 'assigned', revision: '1', mediaId: assignedId, binaryVersion: item.binaryVersion }
      : { state: 'unassigned', revision: '2', mediaId: null, binaryVersion: null };
    const media = state.includeExtra ? [item, { ...item, id: extraId, name: 'Second.png' }] : [item];
    const payload = { format: 'bethel-presenter-media-manifest', version, branchId: branch, media, shortcuts };
    if (version >= 2) {
      for (const slot of addedSlots) shortcuts[slot] = { state: 'not_managed', revision: null, mediaId: null, binaryVersion: null };
      shortcuts.offering = { state: 'assigned', revision: '1', mediaId, binaryVersion: item.binaryVersion };
    }
    if (version === 3) shortcuts.weddingBanns = { state: 'assigned', revision: '1', mediaId, binaryVersion: item.binaryVersion };
    return { body, value: { ...payload, manifestRevision: createHash('sha256').update(JSON.stringify(payload)).digest('hex') } };
  };
  const handler = (request, response) => {
    if (state.reject || request.headers.authorization !== `Bearer ${key}`) { response.writeHead(401); response.end(); return; }
    const current = manifest();
    const slotsRequest = /^\/api\/presenter\/v1\/media\/manifest\?slots=(12|13)$/.exec(request.url);
    if (slotsRequest) {
      // The real website answers any slot count it does not know with version 1.
      const known = Number(slotsRequest[1]) === { 1: 0, 2: 12, 3: 13 }[state.manifestVersion];
      response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(known ? current.value : manifest(1).value)); return;
    }
    const isExtra = request.url === `/api/presenter/v1/media/${extraId}/versions/${versions[state.version]}`;
    if (request.url === `/api/presenter/v1/media/${mediaId}/versions/${versions[state.version]}` || (state.includeExtra && isExtra)) {
      let body = Buffer.from(current.body);
      if (state.corrupt || (isExtra && state.corruptExtra)) body[body.length - 1] ^= 1;
      if (state.overflow) body = Buffer.concat([body, Buffer.from('x')]);
      if (state.truncated) body = body.subarray(0, body.length - 1);
      if (state.ranged && request.headers.range) {
        const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range);
        if (!range) { response.writeHead(416); response.end(); return; }
        const start = Number(range[1]);
        const end = Number(range[2]);
        state.ranges.push([start, end]);
        const contentRange = state.badRange && start > 0 ? `bytes 0-${end - start}/${body.length}`
          : `bytes ${start}-${end}/${body.length}`;
        response.writeHead(206, { 'Content-Type': 'image/png', 'Content-Range': contentRange,
          'Content-Length': end - start + 1 });
        response.end(body.subarray(start, end + 1));
        if (state.revokeAfterFirst) state.reject = true;
        return;
      }
      response.writeHead(200, { 'Content-Type': 'image/png' }); response.end(body);
      if (state.changeAfterDownload) state.assignment = 'unassigned';
      return;
    }
    response.writeHead(404); response.end();
  };
  const tlsDir = process.env.BETHEL_TEST_SYNC_TLS_DIR;
  const server = tlsDir
    ? https.createServer({ key: fsSync.readFileSync(path.join(tlsDir, 'key.pem')),
      cert: fsSync.readFileSync(path.join(tlsDir, 'cert.pem')) }, handler)
    : http.createServer(handler);
  server.fixtureOrigin = () => `${tlsDir ? 'https' : 'http'}://127.0.0.1:${server.address().port}`;
  return { state, server };
}

test('media sync downloads large files in authenticated ranges and rejects a wrong range', {
  timeout: 120000, skip: process.platform !== 'win32',
}, async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-media-ranges-'));
  const { state, server } = fixtureServer();
  state.large = true;
  state.ranged = true;
  let app;
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    app = await electron.launch(launchOptions(profile));
    const page = await app.firstWindow();
    await page.evaluate(({ endpoint, branchKey }) => window.presenter.configureWebsiteSync(endpoint, branchKey),
      { endpoint: server.fixtureOrigin(), branchKey: key });
    const stage = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
    state.badRange = true;
    const failed = await page.evaluate(({ token, id }) => window.presenter.applyWebsiteMediaSync(token, [id], []),
      { token: stage.token, id: mediaId });
    assert.match(failed.failures[0].error, /invalid headers/);
    assert.equal(failed.library.items.filter((item) => !item.bundled).length, 0);
    state.badRange = false;
    state.revokeAfterFirst = true;
    const revokedStage = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
    await assert.rejects(page.evaluate(({ token, id }) => window.presenter.applyWebsiteMediaSync(token, [id], []),
      { token: revokedStage.token, id: mediaId }), /rejected or revoked/);
    assert.equal((await page.evaluate(() => window.presenter.getMediaLibrary())).items.filter((item) => !item.bundled).length, 0);
    state.reject = false;
    state.revokeAfterFirst = false;
    state.ranges = [];
    const retry = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
    const result = await page.evaluate(({ token, id }) => window.presenter.applyWebsiteMediaSync(token, [id], []),
      { token: retry.token, id: mediaId });
    assert.deepEqual(result.failures, []);
    assert.ok(state.ranges.length > 7);
    assert.ok(state.ranges.every(([start, end]) => end - start + 1 <= 3 * 1024 * 1024));
    const item = result.library.items.find((entry) => !entry.bundled);
    const saved = await fs.readFile(path.join(profile, 'media', `${item.id}.png`));
    assert.equal(saved.length, png.length + 21 * 1024 * 1024);
    assert.deepEqual(saved.subarray(0, png.length), png);
  } finally {
    if (app) await app.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(profile, { recursive: true, force: true });
  }
});

for (const [version, slot] of [[2, 'offering'], [3, 'weddingBanns']]) test(`media sync applies a version ${version} manifest assignment for ${slot}`, {
  timeout: 60000, skip: process.platform !== 'win32',
}, async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-media-slots-'));
  const { state, server } = fixtureServer();
  state.manifestVersion = version;
  let app;
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    app = await electron.launch(launchOptions(profile));
    const page = await app.firstWindow();
    await page.evaluate(({ endpoint, branchKey }) => window.presenter.configureWebsiteSync(endpoint, branchKey),
      { endpoint: server.fixtureOrigin(), branchKey: key });
    const stage = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
    const result = await page.evaluate(({ token, id, slot }) => window.presenter.applyWebsiteMediaSync(token, [id], [slot]),
      { token: stage.token, id: mediaId, slot });
    assert.deepEqual(result.failures, []);
    assert.equal(result.library.assignments[slot], result.library.items.find((item) => !item.bundled).id);
  } finally {
    if (app) await app.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(profile, { recursive: true, force: true });
  }
});

test('media sync reviews assignments, retains versions and preserves state on failure', {
  timeout: 120000, skip: process.platform !== 'win32',
}, async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-media-sync-'));
  const { state, server } = fixtureServer();
  let app;
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const launch = () => electron.launch(launchOptions(profile));
    app = await launch();
    let page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.prototype.show = function () {}; });
    await page.evaluate(({ endpoint, branchKey }) => window.presenter.configureWebsiteSync(endpoint, branchKey),
      { endpoint: server.fixtureOrigin(), branchKey: key });
    const before = await page.evaluate(() => window.presenter.getMediaLibrary());
    const stage = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
    assert.deepEqual(await page.evaluate(() => window.presenter.getMediaLibrary()), before);
    await assert.rejects(page.evaluate((token) => window.presenter.applyWebsiteMediaSync(token, [], ['intro']), stage.token), /required media/);
    await page.getByRole('button', { name: 'Navigation menu' }).click();
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Media', exact: true }).click();
    await page.evaluate(async () => {
      const displays = await window.presenter.getDisplays();
      await window.presenter.startProjection(displays[0].id);
      await window.presenter.showProjection('Fictional live output');
    });
    const liveBefore = await page.evaluate(() => window.presenter.getProjection());
    await page.getByRole('button', { name: 'Check website media' }).click();
    const review = page.getByRole('region', { name: 'Review website media' });
    await review.getByText('Fictional.png', { exact: false }).first().waitFor();
    assert.equal(await review.getByLabel(/Intro:.*Fictional.png/).isChecked(), false);
    await review.getByLabel(/Intro:.*Fictional.png/).check();
    assert.equal(await review.getByLabel(/Fictional.png.*required/).isChecked(), true);
    await review.getByRole('button', { name: 'Download and apply selected' }).click();
    await page.getByText(/Selected website media and assignments applied/).waitFor();
    const first = await page.evaluate(() => window.presenter.getMediaLibrary());
    const firstFile = first.items.find((item) => !item.bundled);
    assert.ok(firstFile);
    assert.equal(first.assignments.intro, firstFile.id);
    assert.equal(first.assignments.outro, before.assignments.outro);
    assert.deepEqual(await page.evaluate(() => window.presenter.getProjection()), liveBefore);

    state.version = 1;
    const newer = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
    assert.equal(newer.media[0].available, false);
    const updated = await page.evaluate(({ token, id }) => window.presenter.applyWebsiteMediaSync(token, [id], []),
      { token: newer.token, id: mediaId });
    assert.deepEqual(updated.failures, []);
    assert.equal(updated.library.items.filter((item) => !item.bundled).length, 2);
    assert.equal(updated.library.assignments.intro, firstFile.id);
    await fs.access(path.join(profile, 'media', `${firstFile.id}.png`));

    state.assignment = 'unassigned';
    await page.getByRole('button', { name: 'Check website media' }).click();
    await review.getByText(/Clear assignment/).waitFor();
    assert.equal(await review.getByLabel(/Intro:.*Clear assignment/).isChecked(), false);
    assert.equal((await page.evaluate(() => window.presenter.getMediaLibrary())).assignments.intro, firstFile.id);
    await review.getByLabel(/Intro:.*Clear assignment/).check();
    await review.getByRole('button', { name: 'Download and apply selected' }).click();
    await page.waitForFunction(async () => (await window.presenter.getMediaLibrary()).assignments.intro === null);
    await fs.access(path.join(profile, 'media', `${firstFile.id}.png`));
    await app.close(); app = await launch(); page = await app.firstWindow();
    const restored = await page.evaluate(() => window.presenter.getMediaLibrary());
    assert.equal(restored.items.filter((item) => !item.bundled).length, 2);
    assert.equal(restored.assignments.intro, null);
    assert.equal((await page.evaluate(() => window.presenter.stageWebsiteMediaSync())).media[0].available, true);

    state.version = 0;
    const localId = restored.items.find((item) => !item.bundled && item.id !== firstFile.id).id;
    await page.evaluate((id) => window.presenter.removeMedia(id), firstFile.id);
    const current = await page.evaluate(() => window.presenter.getMediaLibrary());
    state.assignment = 'assigned';
    const changedStage = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
    state.changeAfterDownload = true;
    await assert.rejects(page.evaluate(({ token, id }) => window.presenter.applyWebsiteMediaSync(token, [id], []),
      { token: changedStage.token, id: mediaId }), /changed during download/);
    assert.deepEqual(await page.evaluate(() => window.presenter.getMediaLibrary()), current);
    assert.deepEqual((await fs.readdir(path.join(profile, 'media'))).filter((name) => name.endsWith('.syncing')), []);
    state.changeAfterDownload = false;
    state.assignment = 'assigned';
    for (const [failure, expected] of [['corrupt', /integrity check/], ['overflow', /too large/], ['truncated', /integrity check/]]) {
      const failedStage = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
      state[failure] = true;
      const result = await page.evaluate(({ token, id }) => window.presenter.applyWebsiteMediaSync(token, [id], ['intro']),
        { token: failedStage.token, id: mediaId });
      assert.match(result.failures[0].error, expected);
      assert.deepEqual(result.skippedSlots, ['intro']);
      assert.deepEqual(await page.evaluate(() => window.presenter.getMediaLibrary()), current);
      assert.deepEqual((await fs.readdir(path.join(profile, 'media'))).filter((name) => name.endsWith('.syncing')), []);
      state[failure] = false;
    }
    assert.ok(localId);
    state.version = 1;
    const unchangedStage = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
    await page.evaluate(() => window.presenter.assignMedia('prayer', 'default-intro', 'service-prayer'));
    await assert.rejects(page.evaluate(({ token, id }) => window.presenter.applyWebsiteMediaSync(token, [id], []),
      { token: unchangedStage.token, id: mediaId }), /local media library changed/);
    await page.evaluate(() => window.presenter.assignMedia('prayer', 'service-prayer', 'default-intro'));
    const damagedStage = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
    const localPath = path.join(profile, 'media', `${localId}.png`);
    await fs.writeFile(localPath, Buffer.concat([png, Buffer.from('x')]));
    const damaged = await page.evaluate(({ token, id }) => window.presenter.applyWebsiteMediaSync(token, [id], ['intro']),
      { token: damagedStage.token, id: mediaId });
    assert.match(damaged.failures[0].error, /local copy.*changed/i);
    assert.deepEqual(damaged.skippedSlots, ['intro']);
    await fs.writeFile(localPath, png);
    state.reject = true;
    await assert.rejects(page.evaluate(() => window.presenter.stageWebsiteMediaSync()), /rejected or revoked/);
    await app.close(); app = null;
    const interruptedId = randomUUID();
    const temporary = path.join(profile, 'media', `${interruptedId}.png.syncing`);
    const published = path.join(profile, 'media', `${interruptedId}.png`);
    await fs.writeFile(temporary, png);
    await fs.link(temporary, published);
    await fs.writeFile(path.join(profile, 'media-sync-operation.json'),
      JSON.stringify({ version: 1, files: [{ id: interruptedId, extension: 'png' }] }));
    app = await launch(); page = await app.firstWindow();
    assert.deepEqual(await page.evaluate(() => window.presenter.getMediaLibrary()), current);
    await assert.rejects(fs.access(temporary), { code: 'ENOENT' });
    await assert.rejects(fs.access(published), { code: 'ENOENT' });
    await app.close(); app = null;
    await fs.rename(localPath, `${localPath}.syncing`);
    await fs.writeFile(path.join(profile, 'media-sync-operation.json'),
      JSON.stringify({ version: 1, files: [{ id: localId, extension: 'png' }] }));
    app = await launch(); page = await app.firstWindow();
    assert.deepEqual(await fs.readFile(localPath), png);
    await assert.rejects(fs.access(`${localPath}.syncing`), { code: 'ENOENT' });
  } finally {
    if (app) await app.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(profile, { recursive: true, force: true });
  }
});

test('media sync refuses to exceed the shared 50-file gallery limit', {
  timeout: 60000, skip: process.platform !== 'win32',
}, async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-media-sync-limit-'));
  const { server } = fixtureServer();
  let app;
  try {
    await fs.mkdir(path.join(profile, 'media'));
    const items = await Promise.all(Array.from({ length: 50 }, async (_, index) => {
      const id = randomUUID();
      await fs.writeFile(path.join(profile, 'media', `${id}.png`), png);
      return { id, name: `Local ${index}.png`, type: 'image', loop: false, bundled: false, extension: 'png' };
    }));
    const assignments = Object.fromEntries(slots.map((slot) => [slot, null]));
    assignments.intro = 'default-intro'; assignments.outro = 'default-outro-loop';
    await fs.writeFile(path.join(profile, 'media-library.json'), JSON.stringify({ version: 1, items, assignments,
      backgroundId: null, logo: { style: 'none', position: 'top-right', onMedia: false }, audio: false }));
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    app = await electron.launch(launchOptions(profile));

    const page = await app.firstWindow();
    await page.evaluate(({ endpoint, branchKey }) => window.presenter.configureWebsiteSync(endpoint, branchKey),
      { endpoint: server.fixtureOrigin(), branchKey: key });
    const stage = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
    assert.equal(stage.freeSlots, 0);
    await assert.rejects(page.evaluate(({ token, id }) => window.presenter.applyWebsiteMediaSync(token, [id], []),
      { token: stage.token, id: mediaId }), /50-file gallery limit/);
    assert.equal((await page.evaluate(() => window.presenter.getMediaLibrary())).items.filter((item) => !item.bundled).length, 50);
  } finally {
    if (app) await app.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(profile, { recursive: true, force: true });
  }
});

test('partial media failures retain verified downloads and skip dependent assignments', {
  timeout: 60000, skip: process.platform !== 'win32',
}, async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-media-sync-partial-'));
  const { state, server } = fixtureServer();
  state.includeExtra = true; state.introExtra = true; state.corruptExtra = true;
  let app;
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    app = await electron.launch(launchOptions(profile));
    const page = await app.firstWindow();
    await page.evaluate(({ endpoint, branchKey }) => window.presenter.configureWebsiteSync(endpoint, branchKey),
      { endpoint: server.fixtureOrigin(), branchKey: key });
    const stage = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
    const result = await page.evaluate(({ token, ids }) => window.presenter.applyWebsiteMediaSync(token, ids, ['intro']),
      { token: stage.token, ids: [mediaId, extraId] });
    assert.equal(result.library.items.filter((item) => !item.bundled).length, 1);
    assert.equal(result.library.assignments.intro, 'service-intro-loop');
    assert.deepEqual(result.skippedSlots, ['intro']);
    assert.equal(result.failures[0].id, extraId);
    assert.match(result.failures[0].error, /integrity check/);
    state.corruptExtra = false;
    const retry = await page.evaluate(() => window.presenter.stageWebsiteMediaSync());
    assert.equal(retry.media.find((item) => item.id === mediaId).available, true);
    assert.equal(retry.media.find((item) => item.id === extraId).available, false);
    const finished = await page.evaluate(({ token, id }) => window.presenter.applyWebsiteMediaSync(token, [id], ['intro']),
      { token: retry.token, id: extraId });
    assert.deepEqual(finished.failures, []);
    assert.equal(finished.library.items.filter((item) => !item.bundled).length, 2);
    assert.notEqual(finished.library.assignments.intro, 'service-intro-loop');
  } finally {
    if (app) await app.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(profile, { recursive: true, force: true });
  }
});
