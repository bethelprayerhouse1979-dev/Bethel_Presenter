const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

test('direct song sync stages before confirmation and preserves the library on download failures', {
  timeout: 60000, skip: process.platform !== 'win32',
}, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-song-sync-'));
  const key = `bph1.${'A'.repeat(22)}.${'B'.repeat(43)}`;
  let snapshot = JSON.stringify({
    format: 'bethel-presenter-songs', version: 1, intent: 'website-full-snapshot',
    libraryId: 'fictional-library', snapshotId: 'fictional-snapshot',
    exportedAt: '2026-12-24T00:00:00.000Z', songCount: 1,
    songs: [{
      id: 'fictional-song', version: 1, revision: null, title: 'Fictional website song',
      titleTamil: null, author: null, copyright: null, publicationStatus: 'unpublished', reviewStatus: 'unverified',
      warnings: [], sections: [{ kind: 'verse', label: 'Verse 1', text: 'Invented fixture line' }],
    }],
  });
  let mode = 'ok';
  const requests = [];
  const handler = (request, response) => {
    requests.push({ path: request.url, authorization: request.headers.authorization });
    if (mode === 'rejected') { response.writeHead(401); response.end(); return; }
    if (mode === 'large') { response.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': String(64 * 1024 * 1024 + 1) }); response.end(); return; }
    if (mode === 'invalid') { response.writeHead(200, { 'Content-Type': 'application/json' }); response.end('{'); return; }
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(snapshot);
  };
  const tlsDir = process.env.BETHEL_TEST_SYNC_TLS_DIR;
  const server = tlsDir
    ? https.createServer({ key: await fs.readFile(path.join(tlsDir, 'key.pem')),
      cert: await fs.readFile(path.join(tlsDir, 'cert.pem')) }, handler)
    : http.createServer(handler);
  let app;
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const executablePath = process.env.BETHEL_TEST_EXECUTABLE;
    app = await electron.launch({
      ...(executablePath ? { executablePath: path.resolve(executablePath) } : {}),
      args: [...(executablePath ? [] : [process.env.BETHEL_TEST_APP_DIR || path.join(__dirname, '..')]), `--user-data-dir=${userData}`],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined },
    });
    const page = await app.firstWindow();
    await page.evaluate(({ endpoint, branchKey }) => window.presenter.configureWebsiteSync(endpoint, branchKey), {
      endpoint: `${tlsDir ? 'https' : 'http'}://127.0.0.1:${server.address().port}`, branchKey: key,
    });
    const before = await page.evaluate(() => window.presenter.getSongs());
    const stage = await page.evaluate(() => window.presenter.stageWebsiteSongSync());
    assert.deepEqual(await page.evaluate(() => window.presenter.getSongs()), before);
    assert.equal(stage.intent, 'merge');
    assert.deepEqual(requests[0], { path: '/api/presenter/v1/songs/snapshot', authorization: `Bearer ${key}` });
    await page.evaluate((token) => window.presenter.applyStagedSongs(token), stage.token);
    const after = await page.evaluate(() => window.presenter.getSongs());
    assert.equal(after.songs[0].website.base.title, 'Fictional website song');
    assert.equal(after.songs[0].website.base.publicationStatus, 'unpublished');

    for (const [failure, message] of [
      ['rejected', /rejected or revoked/], ['large', /64 MiB limit/], ['invalid', /valid JSON/],
    ]) {
      mode = failure;
      const error = await page.evaluate(async () => {
        try { await window.presenter.stageWebsiteSongSync(); return ''; }
        catch (failure) { return failure.message; }
      });
      assert.match(error, message);
      assert.deepEqual(await page.evaluate(() => window.presenter.getSongs()), after);
    }

    mode = 'ok';
    const locallyEdited = await page.evaluate(async () => {
      const current = await window.presenter.getSongs();
      current.songs[0].local = { title: 'Local correction', titleTamil: null, author: null, copyright: null,
        slides: [{ kind: 'Verse', label: 'Verse 1', text: 'Locally edited fictional words' }] };
      current.songs[0].hidden = true;
      current.songs.push({ id: 'local-only', origin: 'local', website: null, hidden: false,
        acknowledged: false, reviewed: false, issues: [], local: {
          title: 'Local song', titleTamil: null, author: null, copyright: null,
          slides: [{ kind: 'Verse', label: 'Verse 1', text: 'Fictional local words' }],
        } });
      current.schedule = ['local-only'];
      return window.presenter.updateSongs(current, current.generation);
    });
    const newer = JSON.parse(snapshot);
    newer.snapshotId = 'fictional-newer';
    newer.songs[0].version = 2;
    newer.songs[0].title = 'New website version';
    snapshot = JSON.stringify(newer);
    const conflict = await page.evaluate(() => window.presenter.stageWebsiteSongSync());
    assert.match(conflict.summary, /1 conflicts/);
    assert.deepEqual(await page.evaluate(() => window.presenter.getSongs()), locallyEdited);
    await page.evaluate((token) => window.presenter.applyStagedSongs(token), conflict.token);
    const merged = await page.evaluate(() => window.presenter.getSongs());
    assert.equal(merged.songs[0].website.base.title, 'Fictional website song');
    assert.equal(merged.songs[0].website.incoming.title, 'New website version');
    assert.equal(merged.songs[0].local.title, 'Local correction');
    assert.equal(merged.songs[0].hidden, true);
    assert.equal(merged.songs[1].local.title, 'Local song');
    assert.deepEqual(merged.schedule, ['local-only']);
  } finally {
    if (app) await app.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(userData, { recursive: true, force: true });
  }
});
