'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

const songItem = (id, title, words) => ({ id, origin: 'local', website: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
  local: { title, titleTamil: null, author: null, copyright: null, slides: words.map((text, index) => ({ kind: 'Verse', label: `Verse ${index + 1}`, text })) } });
const songs = [songItem('one', 'Fictional opening song', ['Opening first', 'Opening second']), songItem('two', 'Fictional closing song', ['Closing lantern words'])];

const running = new WeakMap();
async function launch(t, userData) {
  const folder = userData ?? await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-service-'));
  if (!userData) {
    await fs.mkdir(path.join(folder, 'songs'), { recursive: true });
    await fs.writeFile(path.join(folder, 'songs', 'library.json'), JSON.stringify({ version: 1, generation: 1, songs, schedule: ['one'] }));
  }
  const executablePath = process.env.BETHEL_TEST_EXECUTABLE;
  const app = await electron.launch({ ...(executablePath ? { executablePath: path.resolve(executablePath) } : {}),
    args: [...(executablePath ? [] : [process.env.BETHEL_TEST_APP_DIR || path.join(__dirname, '..')]), `--user-data-dir=${folder}`],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } });
  const apps = running.get(t) ?? [];
  if (!apps.length) t.after(async () => {
    // One test ends the app itself, and closing that one again would never finish.
    for (const item of apps) if (item.child.exitCode === null && item.child.signalCode === null) await item.app.close();
    await fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  running.set(t, apps);
  apps.push({ app, child: app.process() });
  const page = await app.firstWindow();
  page.setDefaultTimeout(10_000);
  return { app, page, userData: folder };
}
async function open(page, name) {
  await page.getByRole('button', { name: 'Navigation menu' }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name, exact: true }).click();
}
async function until(check, message) {
  const end = Date.now() + 10_000;
  while (Date.now() < end) { if (await check()) return; await new Promise((resolve) => setTimeout(resolve, 60)); }
  assert.fail(message);
}
const projection = (page) => page.evaluate(() => window.presenter.getProjection());

test('a whole service is built and run from the Service Order page', { timeout: 90_000 }, async (t) => {
  const { app, page } = await launch(t);
  await open(page, 'Service Order');
  const add = page.getByRole('complementary', { name: 'Add to the service order' }), list = page.getByRole('list', { name: 'Service order' });
  await add.getByRole('button', { name: 'Add 1 song(s) from Schedule' }).click();
  await list.getByText('Fictional opening song').waitFor();
  await add.getByRole('button', { name: 'Note', exact: true }).click();
  await add.getByLabel('Reminder for the operator').fill('Fictional reminder');
  await add.getByRole('button', { name: 'Add note' }).click();
  await list.getByText('Fictional reminder').waitFor();
  await add.getByRole('button', { name: 'Bible', exact: true }).click();
  await add.getByRole('combobox').fill('jn 3 16-17');
  await add.getByRole('combobox').press('Enter');
  await until(async () => await list.getByRole('listitem').count() === 3, 'the passage is added');
  await add.getByRole('button', { name: 'Shortcuts', exact: true }).click();
  await add.getByRole('button', { name: 'Add Special Notice' }).click();
  await list.getByText('No media is assigned to this shortcut').waitFor();
  await add.getByRole('button', { name: 'Songs', exact: true }).click();
  await add.getByLabel('Search songs to add').fill('closing');
  await add.getByRole('button', { name: 'Add Fictional closing song' }).click();
  await list.getByText('Fictional closing song').waitFor();
  await list.getByRole('button', { name: 'Move Fictional closing song up' }).click();
  await until(async () => (await list.getByRole('listitem').nth(3).textContent()).includes('closing'), 'the song moves above the shortcut');
  await list.getByRole('listitem').nth(3).dragTo(list.getByRole('listitem').nth(2));
  await until(async () => (await list.getByRole('listitem').nth(2).textContent()).includes('closing'), 'dragging moves the song');
  await list.getByRole('listitem').nth(2).dragTo(list.getByRole('listitem').nth(3));
  await until(async () => (await list.getByRole('listitem').nth(3).textContent()).includes('closing'), 'dragging moves it back');

  const go = page.locator('.service-go');
  assert.equal(await go.isDisabled(), true, 'nothing can be sent while output is off');
  await page.evaluate(() => window.presenter.startProjection(null));
  await go.click();
  await until(async () => (await projection(page)).song?.id === 'one', 'the first song is Live');
  await page.getByRole('button', { name: 'Next slide' }).click();
  await until(async () => (await projection(page)).song?.index === 1, 'the next slide is Live');
  await page.getByRole('button', { name: 'Next slide' }).click();
  await page.getByText('This is the last slide of this song.').waitFor();
  await page.getByRole('group', { name: 'Slides on screen now' }).getByRole('button', { name: 'Verse 1' }).click();
  await until(async () => (await projection(page)).song?.index === 0, 'a slide can be chosen directly');
  await go.click();
  await until(async () => (await projection(page)).bible?.location?.verse === 16, 'the note is skipped and the passage is Live');
  await page.getByRole('button', { name: 'Next slide' }).click();
  await until(async () => (await projection(page)).bible?.location?.verse === 17, 'the passage continues');
  await go.click();
  await until(async () => (await projection(page)).song?.id === 'two', 'the closing song is Live');
  const before = await projection(page);
  await go.click();
  await page.getByText('No media is assigned to that service shortcut.').waitFor();
  assert.equal((await projection(page)).version, before.version, 'a failed item leaves the output alone');
  assert.match(await list.locator('.is-current').textContent(), /closing/);

  await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); }, path.join(__dirname, '..', 'public', 'obs-artwork', 'a1.png'));
  await page.evaluate(async () => {
    const library = await window.presenter.importMedia();
    await window.presenter.assignMedia('specialNotice', library.items.find((item) => !item.bundled).id, library.assignments.specialNotice);
  });
  await go.click();
  await until(async () => (await projection(page)).media !== null, 'the shortcut media is Live');
  await page.getByText('End of the service order').waitFor();
  await page.getByRole('button', { name: 'Start from the top' }).click();
  await go.getByText('Fictional opening song').waitFor();
});

test('a downloaded announcement is measured and sent from the order', { timeout: 90_000 }, async (t) => {
  const { app, page } = await launch(t);
  if (!await app.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable())) { t.skip('Windows secure storage unavailable'); return; }
  // Dates follow the website's India calendar day, which ends at 18:30 UTC.
  const day = (offset) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
  const post = (id, title, expires) => ({ id, revision: 'r1', kind: 'text', category: 'ANNOUNCEMENT', title: { en: title, ta: null },
    body: { en: { v: 1, blocks: [{ t: 'p', spans: [{ text: `${title} body` }] }] }, ta: { v: 1, blocks: [{ t: 'p', spans: [{ text: `${title} body` }] }] } },
    visibility: { showFrom: day(-9), showThrough: day(expires), expiresAt: `${day(expires)}T18:30:00.000Z` } });
  const announcements = [post('current', 'Fictional picnic', 5), post('expired', 'Fictional past event', -2)];
  await app.evaluate((_electron, body) => { globalThis.fetch = async () => new Response(body, { headers: { 'content-type': 'application/json' } }); },
    JSON.stringify({ format: 'bethel-presenter-announcements', version: 2, sourceId: 'site', snapshotId: 'one', generatedAt: new Date().toISOString(), branchId: 'branch',
      branchName: 'Fictional branch', timezone: 'Asia/Kolkata', asOfDate: day(0), complete: true, itemCount: 2, announcements, assets: [] }));
  await page.evaluate((key) => window.presenter.configureWebsiteSync('https://example.invalid', key), `bph1.${'a'.repeat(22)}.${'b'.repeat(43)}`);
  await page.evaluate(async () => window.presenter.applyAnnouncements((await window.presenter.stageAnnouncements()).token, false));
  await page.evaluate(() => window.presenter.updateServiceOrder([{ id: 'a', kind: 'announcement', postId: 'current', title: 'Fictional picnic' },
    { id: 'b', kind: 'announcement', postId: 'expired', title: 'Fictional past event' }], 0).then(() => window.presenter.startProjection(null)));
  await open(page, 'Service Order');
  await page.locator('.service-go').click();
  await until(async () => (await projection(page)).announcement?.postId === 'current', 'the announcement is Live');
  assert.equal(await page.locator('body > .ann-measure, .app > .ann-measure').count(), 0, 'the measuring element is removed');
  await page.locator('.service-go').click();
  await page.getByText('This announcement has expired. Open Bethel Announcements to send it deliberately.').waitFor();
  assert.equal((await projection(page)).announcement.postId, 'current');
});

test('the Bible box jumps without changing output, and Enter again goes Live', { timeout: 60_000 }, async (t) => {
  const { page } = await launch(t);
  await open(page, 'Bible');
  const box = page.getByRole('combobox', { name: 'Find a Bible passage' });
  await box.fill('ps 119 105');
  await box.press('Enter');
  await page.getByRole('button', { name: 'Present verse 105', pressed: true }).waitFor();
  await until(() => page.locator('#verse-row-105').evaluate((row) => {
    const at = row.getBoundingClientRect(), list = row.closest('.verse-list').getBoundingClientRect();
    return at.top >= list.top - 1 && at.bottom <= list.bottom + 1;
  }), 'the verse is scrolled into view');
  assert.equal((await projection(page)).status, 'stopped');
  await page.evaluate(() => window.presenter.startProjection(null));
  await page.getByText('Press Enter again to show it Live').waitFor();
  await box.press('Enter');
  await until(async () => (await projection(page)).bible?.location?.verse === 105, 'the second Enter sends it');
  const version = (await projection(page)).version;
  await box.fill('for god so loved');
  await page.getByRole('option').first().waitFor();
  await box.press('Enter');
  await page.getByRole('button', { name: 'Present verse 16', pressed: true }).waitFor();
  assert.equal((await projection(page)).version, version, 'finding words does not change output');
  await box.fill('john 99');
  await page.getByText('has no chapter 99', { exact: false }).waitFor();
  await box.press('Escape');
  assert.equal(await page.locator('.finder-results').count(), 0);
  await page.evaluate(() => localStorage.setItem('bethel-presenter-shortcuts-v1', JSON.stringify({ ...Object.fromEntries(
    ['blank', 'go-live', 'stop', 'search', 'intro', 'offering', 'testimonies', 'godsWord', 'dedication', 'weddingBanns', 'prayer', 'announcement', 'communion',
      'monthlyPromise', 'yearlyPromise', 'specialNotice', 'outro'].map((id) => [id, ''])), 'bible-jump': 'Ctrl+J' })));
  await page.reload();
  await page.getByRole('heading', { name: 'Serve the LORD with gladness.' }).waitFor();
  await page.keyboard.press('Control+j');
  await until(() => page.evaluate(() => document.activeElement?.id === 'bible-finder'), 'the shortcut opens the Bible box');
});

test('phones run the service, find verses and songs, and view-only phones cannot', { timeout: 90_000 }, async (t) => {
  const { app, page } = await launch(t);
  await page.evaluate(() => window.presenter.saveRemoteCode('fictional-code'));
  const { url } = await page.evaluate(() => window.presenter.startRemote('127.0.0.1'));
  const origin = new URL(url).origin;
  const library = await page.evaluate(() => window.presenter.getBibleLibrary());
  await page.evaluate((pair) => window.presenter.updateServiceOrder([{ id: 'a', kind: 'song', songId: 'two', title: 'Fictional closing song' },
    { id: 'n', kind: 'note', title: 'Fictional reminder' },
    { id: 'b', kind: 'bible', ...pair, book: 43, chapter: 3, verse: 16, endVerse: 16, title: 'John 3:16' }], 0), { primaryId: library.primaryId, secondaryId: library.secondaryId });

  const connect = await fetch(`${origin}/remote/api/connect`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Fictional viewer', code: 'fictional-code' }) });
  const Cookie = connect.headers.get('set-cookie').split(';')[0];
  const approve = async (name, role) => {
    await until(async () => (await page.evaluate(() => window.presenter.getRemoteStatus())).pending.some((item) => item.name === name), `${name} asks for access`);
    await page.evaluate(async ({ name: wanted, role: given }) => {
      const status = await window.presenter.getRemoteStatus();
      await window.presenter.approveRemoteRequest(status.pending.find((item) => item.name === wanted).id, given);
    }, { name, role });
  };
  assert.equal((await fetch(`${origin}/remote/api/service`, { headers: { Cookie } })).status, 403);
  await approve('Fictional viewer', 'view');
  const send = (body) => fetch(`${origin}/remote/api/present`, { method: 'POST', headers: { Origin: origin, Cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  for (const body of [{ kind: 'output', action: 'blank' }, { kind: 'step', direction: 1 }, { kind: 'service', id: 'a' }, { kind: 'shortcut', slot: 'intro' }]) assert.equal((await send(body)).status, 403, body.kind);
  assert.equal((await fetch(`${origin}/remote/api/service`, { headers: { Cookie } })).status, 200);
  assert.equal((await fetch(`${origin}/remote/api/find?q=jn&extra=1`, { headers: { Cookie } })).status, 400);

  const opened = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow }, address) => {
    void new BrowserWindow({ show: false, width: 390, height: 844, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } }).loadURL(address);
  }, url);
  const phone = await opened;
  phone.setDefaultTimeout(10_000);
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.getByLabel('Device name').fill('Fictional phone');
  await phone.getByLabel('Remote code').fill('fictional-code');
  await phone.getByRole('button', { name: 'Request access' }).click();
  await approve('Fictional phone', 'control');
  await phone.getByText('Approved for control').waitFor();
  await phone.locator('#next-item-title').getByText('Fictional closing song').waitFor();
  assert.equal(await phone.locator('#next-item').isDisabled(), true, 'nothing is sent while output is off');
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scrolling');
  await page.evaluate(() => window.presenter.startProjection(null));
  await phone.locator('#next-item:enabled').click();
  await until(async () => (await projection(page)).song?.id === 'two', 'the phone sends the first item');
  await phone.getByText('Output renderer confirmed the slide.', { exact: false }).waitFor();
  await phone.locator('#next-item-title').getByText('John 3:16').waitFor();
  await phone.locator('#blank').getByText('Blank').waitFor();
  await phone.locator('#blank').click();
  await until(async () => (await projection(page)).status === 'blank', 'the phone blanks');
  await phone.locator('#blank').getByText('Show').click();
  await until(async () => (await projection(page)).status === 'live', 'the phone shows it again');
  await phone.locator('#next-item:enabled').click();
  await until(async () => (await projection(page)).bible?.location?.verse === 16, 'the note is skipped');
  await phone.locator('#next-item-title').getByText('End of order').waitFor();
  await phone.locator('#step-next:enabled').click();
  await until(async () => (await projection(page)).bible?.location?.verse === 17, 'the phone moves to the next verse');

  await phone.getByLabel('Go to a reference or search words').fill('for god so loved the world');
  const version = (await projection(page)).version;
  await phone.locator('#bible-found button').first().click();
  await phone.locator('#preview-reference').getByText('3:16', { exact: false }).waitFor();
  assert.equal((await projection(page)).version, version, 'finding a verse only previews it');
  await phone.getByRole('button', { name: 'Songs', exact: true }).click();
  await phone.getByLabel('Search all songs').fill('opening second');
  await phone.locator('#song-found button').getByText('Fictional opening song').click();
  await phone.locator('#slides .slide:enabled').nth(1).click();
  await until(async () => { const { song } = await projection(page); return song?.id === 'one' && song.index === 1; }, 'the chosen slide is Live');
  await phone.getByLabel('Search all songs').fill('closing');
  await phone.locator('#song-found button').getByText('Fictional closing song').click();
  await phone.locator('#slides .slide:enabled').first().click();
  await until(async () => (await projection(page)).song?.id === 'two', 'a song outside the Schedule can be used');
  await phone.getByRole('button', { name: 'Service', exact: true }).click();
  await phone.locator('#service-items .is-live').getByText('Fictional closing song').waitFor();
  assert.equal(await phone.locator('#service-shortcuts button[data-slot="specialNotice"]').isDisabled(), true, 'a shortcut without media cannot be sent');
});

test('output left running by a crash is offered back, and an intentional Stop is not', { timeout: 90_000 }, async (t) => {
  const first = await launch(t);
  await first.page.evaluate((slides) => window.presenter.startProjection(null).then(() => window.presenter.showSongProjection({ id: 'one', title: 'Fictional opening song', index: 1,
    slides, appearance: { font: 'baloo', shadow: false } })), [{ label: 'Verse 1', text: 'Opening first' }, { label: 'Verse 2', text: 'Opening second' }]);
  const file = path.join(first.userData, 'last-output.json');
  await until(async () => (await fs.readFile(file, 'utf8').catch(() => '')).includes('Opening second'), 'the output is saved');
  const ended = new Promise((resolve) => first.app.process().once('exit', resolve));
  await first.app.evaluate(() => { setTimeout(() => process.kill(process.pid, 'SIGKILL'), 50); }).catch(() => undefined);
  await ended;

  const { app, page, userData } = await launch(t, first.userData);
  const bar = page.getByRole('region', { name: 'Restore last output' });
  await bar.getByText('Fictional opening song · Verse 2').waitFor();
  assert.equal((await projection(page)).status, 'stopped', 'nothing is shown until asked');
  await bar.getByRole('button', { name: 'Restore', exact: true }).click();
  await until(async () => { const state = await projection(page); return state.status === 'live' && state.song?.index === 1; }, 'the slide is back');
  await bar.waitFor({ state: 'detached' });

  // The projector window fails while the controls keep working.
  await until(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((item) => item.webContents.getURL().includes('view=output') && !item.webContents.isLoading())), 'the output window is ready');
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().includes('view=output')).webContents.forcefullyCrashRenderer(); });
  await bar.getByText('Fictional opening song · Verse 2').waitFor();
  assert.equal((await projection(page)).status, 'stopped');
  await bar.getByRole('button', { name: 'Restore', exact: true }).click();
  await until(async () => (await projection(page)).status === 'live', 'it can be restored in the same session');

  // The controls fail: they come back by themselves and offer the slide.
  const inControls = (code) => app.evaluate(({ BrowserWindow }, text) => {
    const window = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().endsWith('index.html'));
    return window && !window.webContents.isCrashed() && !window.webContents.isLoading() ? window.webContents.executeJavaScript(text) : false;
  }, code);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().endsWith('index.html')).webContents.forcefullyCrashRenderer(); });
  await until(() => inControls("document.querySelector('.recovery-bar')?.textContent.includes('Fictional opening song') ?? false").catch(() => false), 'the controls reopen with the offer');
  await inControls("window.presenter.restoreRecovery().then((state) => state.status)");
  await inControls('window.presenter.stopProjection().then(() => true)');
  assert.equal(await inControls('window.presenter.getRecovery()'), null);
  await until(async () => !await fs.access(file).then(() => true, () => false), 'Stop removes the saved output');
  await app.close();
  const last = await launch(t, userData);
  assert.equal(await last.page.evaluate(() => window.presenter.getRecovery()), null);
});
