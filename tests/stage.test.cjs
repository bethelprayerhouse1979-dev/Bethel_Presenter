'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function until(check, description) {
  const end = Date.now() + 12000;
  while (Date.now() < end) {
    const result = await check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(description);
}

async function launch(t) {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-stage-test-'));
  let app;
  t.after(async () => {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  });
  app = await electron.launch({ args: [path.join(__dirname, '..'), `--user-data-dir=${userData}`],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } });
  const page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.getByRole('heading', { name: 'Serve the LORD with gladness.' }).waitFor();
  return { app, page };
}

const song = { title: 'Fictional song', index: 0, appearance: { font: 'baloo', shadow: false },
  slides: [{ label: 'Verse 1', text: 'Fictional current stanza' }, { label: 'Chorus', text: 'First next line\nSecond next line' }] };
const options = { output: 'third', next: 'stanza', mode: 'down', minutes: 1 };

test('Stage modes, fitted messages, Bible boundary and simulated display safety', { timeout: 90000 }, async (t) => {
  const { app, page } = await launch(t);
  assert.equal((await page.evaluate(() => window.presenter.getStage())).enabled, false);
  await assert.rejects(page.evaluate((value) => window.presenter.startStage(value), options), /not connected/);
  await app.evaluate(({ screen, BrowserWindow }) => {
    const primary = screen.getPrimaryDisplay();
    global.stageTestDisplays = [primary, { ...primary, id: 9002, label: 'Fictional projector' }, { ...primary, id: 9003, label: 'Fictional stage' }];
    screen.getAllDisplays = () => global.stageTestDisplays;
    const show = BrowserWindow.prototype.show;
    const showInactive = BrowserWindow.prototype.showInactive;
    BrowserWindow.prototype.show = function () { if (this.getTitle() !== 'Bethel Presenter Output') return show.call(this); };
    BrowserWindow.prototype.showInactive = function () { if (this.getTitle() !== 'Bethel Presenter Stage view') return showInactive.call(this); };
    screen.emit('display-added', {}, global.stageTestDisplays[1]);
  });
  await page.locator('.qb-handle').click();
  await page.getByRole('region', { name: 'Controls', exact: true }).getByRole('button', { name: 'Stage view', exact: true }).click();
  await page.getByText(/Fictional stage/).waitFor();
  await page.evaluate(() => window.presenter.startProjection(9002));
  await assert.rejects(page.evaluate((value) => window.presenter.startStage(value), { ...options, output: 'second' }), /projector is using/i);
  await page.getByRole('radio', { name: /Third screen \+ link/ }).check();
  const opening = app.waitForEvent('window');
  await page.getByRole('switch', { name: 'Enable Stage view' }).click();
  const stage = await opening;
  stage.setDefaultTimeout(10000);
  await stage.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Timer and quick type' }).click();
  const controls = page.locator('[aria-labelledby="stage-panel-title"]');
  await controls.getByLabel('Quick type').waitFor();
  await page.evaluate(() => window.presenter.changeStageTimer({ action: 'set', mode: 'down', minutes: 1 }));
  await page.evaluate((value) => window.presenter.showSongProjection(value), song);
  await stage.waitForFunction(() => document.querySelector('#live p').textContent.includes('Fictional current stanza'));
  assert.equal(await stage.locator('#next p').textContent(), 'First next line\nSecond next line');
  await page.evaluate(() => window.presenter.setStageNext('line'));
  await stage.waitForFunction(() => document.querySelector('#next p').textContent === 'First next line');
  await page.evaluate(() => window.presenter.showLiveSongSlide(1));
  await stage.waitForFunction(() => document.querySelector('#next small').textContent.includes('End'));
  await page.evaluate(() => window.presenter.showLiveSongSlide(0));
  const shortSongSize = await stage.locator('#live p').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  await page.evaluate(() => window.presenter.showSongProjection({ title: 'Longer song', index: 0, appearance: { font: 'baloo', shadow: false },
    slides: [{ label: 'Verse', text: 'More fictional lyrics for the singers '.repeat(30) }] }));
  await stage.waitForFunction(() => document.querySelector('#live p').textContent.length > 500);
  const longSongSize = await stage.locator('#live p').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  assert.ok(shortSongSize > longSongSize, `Short lyrics ${shortSongSize}px should be larger than long lyrics ${longSongSize}px`);
  await page.evaluate((value) => window.presenter.showSongProjection(value), song);

  await controls.getByLabel('Corner').selectOption('clock');
  await controls.getByLabel('Message placement').selectOption('overlay');
  await controls.getByLabel('Quick type').fill('Hello');
  await stage.waitForFunction(() => document.getElementById('stage').dataset.message === 'full');
  assert.equal(await stage.locator('#live').isVisible(), false);
  assert.equal(await stage.locator('#next').isVisible(), false);
  assert.equal(await stage.locator('#timer').isVisible(), true);
  await stage.setViewportSize({ width: 480, height: 800 });
  const portrait = await stage.evaluate(() => {
    const timer = document.getElementById('timer').getBoundingClientRect();
    const message = document.getElementById('message').getBoundingClientRect();
    return { timerBottom: timer.bottom, messageTop: message.top, messageBottom: message.bottom, height: window.innerHeight };
  });
  assert.ok(portrait.timerBottom <= portrait.messageTop && portrait.messageBottom <= portrait.height, 'Portrait overlay must not cover the clock');
  await stage.setViewportSize({ width: 1280, height: 720 });
  const shortSize = await stage.locator('#message p').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  await page.evaluate(() => window.presenter.setStageMessage('Longer message for the platform '.repeat(5)));
  await stage.waitForFunction(() => document.querySelector('#message p').textContent.length > 100);
  const longSize = await stage.locator('#message p').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  assert.ok(shortSize > longSize, `Short message ${shortSize}px should be larger than long message ${longSize}px`);
  await page.evaluate(() => window.presenter.setStageLayout({ layout: 'words', corner: 'clock', placement: 'bar' }));
  await stage.waitForFunction(() => document.getElementById('stage').dataset.message === 'bar');
  assert.equal(await stage.locator('#live').isVisible(), true);
  assert.equal(await stage.locator('#next').isVisible(), true);
  await page.evaluate(() => window.presenter.setStageMessage(''));
  await stage.waitForFunction(() => document.getElementById('stage').dataset.message === 'none');
  assert.equal(await stage.locator('#live').isVisible(), true);
  await controls.getByLabel('Display').selectOption('timer');
  await stage.waitForFunction(() => document.querySelector('#large-time p').textContent === '1:00');
  assert.equal(await stage.locator('#live').isVisible(), false);
  await page.evaluate(() => window.presenter.changeStageTimer({ action: 'start' }));
  await stage.waitForFunction(() => document.querySelector('#large-time p').textContent === '0:59');
  await page.evaluate(async () => {
    await window.presenter.changeStageTimer({ action: 'pause' });
    await window.presenter.changeStageTimer({ action: 'set', mode: 'up', minutes: 1 });
    await window.presenter.changeStageTimer({ action: 'start' });
  });

  await stage.waitForFunction(() => document.querySelector('#large-time p').textContent === '0:01');
  await page.evaluate(() => window.presenter.setStageLayout({ layout: 'clock', corner: 'timer', placement: 'overlay' }));
  await stage.waitForFunction(() => document.getElementById('large-time').classList.contains('is-clock'));
  await page.evaluate(() => window.presenter.setStageMessage('Pause'));
  await stage.waitForFunction(() => document.getElementById('timer').classList.contains('is-clock'));
  assert.equal(await stage.locator('#large-time').isVisible(), false);
  await page.evaluate(async () => {
    await window.presenter.setStageMessage('');
    await window.presenter.setStageLayout({ layout: 'words', corner: 'none', placement: 'bar' });
    await window.presenter.showSongProjection({ title: 'Long fictional song', index: 0, appearance: { font: 'baloo', shadow: false },
      slides: [{ label: 'Long', text: 'Long fictional words '.repeat(400) }] });
  });
  await stage.locator('#fit-warning').waitFor({ state: 'visible' });

  await controls.getByRole('button', { name: 'bottom', exact: true }).click();
  await controls.getByRole('button', { name: /close/i }).click();
  const handle = page.getByRole('button', { name: /^Stage view controls/ });
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('bethel-presenter-stage-tab-position')));
  const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  const bottom = await handle.boundingBox();
  assert.ok(bottom.y + bottom.height >= viewport.height - 2);
  await page.mouse.move(bottom.x + 20, bottom.y + 10);
  await page.mouse.down();
  await page.mouse.move(viewport.width - 4, viewport.height / 2, { steps: 10 });
  await page.mouse.up();
  assert.equal((await saved()).edge, 'right');
  assert.equal(await controls.count(), 0, 'Dragging the tab must not open the panel');
  const right = await handle.boundingBox();
  assert.ok(right.x + right.width >= viewport.width - 2);
  await handle.click();
  const panelBox = await controls.boundingBox();
  assert.ok(panelBox.x >= 0 && panelBox.x + panelBox.width <= right.x && panelBox.y >= 0 && panelBox.y + panelBox.height <= viewport.height);

  await page.evaluate(async () => {
    await window.presenter.setStageMessage('');
    await window.presenter.setStageLayout({ layout: 'words', corner: 'timer', placement: 'bar' });
    const library = await window.presenter.getBibleLibrary();
    const verses = await window.presenter.getBibleVerses(1, 1);
    const primary = library.editions.find((item) => item.id === library.primaryId);
    const secondary = library.editions.find((item) => item.id === library.secondaryId);
    const show = async (item) => window.presenter.showBibleProjection({ text: item.primary, reference: `${primary.books[0]} 1:${item.number}`,
      primaryId: library.primaryId, secondaryId: library.secondaryId, appearance: { font: 'baloo', shadow: false }, verseRole: 'primary',
      location: { book: 1, chapter: 1, verse: item.number } });
    await show(verses[0]);
  });
  await stage.waitForFunction(() => document.querySelector('#next small').textContent.endsWith('1:2'));
  const last = await page.evaluate(async () => {
    const library = await window.presenter.getBibleLibrary();
    const verses = await window.presenter.getBibleVerses(1, 1);
    const primary = library.editions.find((item) => item.id === library.primaryId);
    const item = verses.at(-1);
    await window.presenter.showBibleProjection({ text: item.primary, reference: `${primary.books[0]} 1:${item.number}`, primaryId: library.primaryId,
      secondaryId: library.secondaryId, appearance: { font: 'baloo', shadow: false }, verseRole: 'primary', location: { book: 1, chapter: 1, verse: item.number } });
    return item.number;
  });
  assert.ok(last > 1);
  await stage.waitForFunction(() => document.querySelector('#next small').textContent.includes('End of chapter'));
  await page.evaluate(async () => {
    const library = await window.presenter.getMediaLibrary();
    await window.presenter.showMedia(library.items[0].id);
  });
  await stage.waitForFunction(() => document.querySelector('#live p').textContent.startsWith('Media:'));
  await page.evaluate(() => window.presenter.blankProjection());
  await stage.waitForFunction(() => document.querySelector('#live p').textContent === '');
  await page.evaluate(() => window.presenter.stopProjection());
  await assert.rejects(page.evaluate(() => window.presenter.startProjection(9003)), /Stage view is using/i);
  const closed = stage.waitForEvent('close');
  await app.evaluate(({ screen }) => { const gone = global.stageTestDisplays.pop(); screen.emit('display-removed', {}, gone); });
  await closed;
  assert.equal((await page.evaluate(() => window.presenter.getStage())).output, 'link');
  assert.match((await page.evaluate(() => window.presenter.getStage())).notice, /disconnected/);
  await app.evaluate(({ screen }) => {
    const main = screen.getPrimaryDisplay();
    global.stageTestDisplays.push({ ...main, id: 9003, label: 'Fictional stage' });
    screen.emit('display-added', {}, global.stageTestDisplays[2]);
  });
  const reopening = app.waitForEvent('window');
  await page.evaluate((value) => window.presenter.startStage(value), options);
  const reopened = await reopening;
  const primaryClose = reopened.waitForEvent('close');
  await app.evaluate(({ screen }) => {
    screen.getPrimaryDisplay = () => global.stageTestDisplays[2];
    screen.emit('display-metrics-changed', {}, global.stageTestDisplays[2], ['bounds']);
  });
  await primaryClose;
  assert.match((await page.evaluate(() => window.presenter.getStage())).notice, /became the primary/);
  await page.evaluate(() => window.presenter.stopStage());
  assert.equal((await page.evaluate(() => window.presenter.getStage())).enabled, false);
});

test('Stage timer formatting and extra display selection handle boundaries', () => {
  const { stageDisplay, stageTimerText } = require('../dist-electron/shared/stage.js');
  const displays = [{ id: 8 }, { id: 1 }, { id: 5 }];
  assert.equal(stageDisplay(displays, 1, 'second').id, 8);
  assert.equal(stageDisplay(displays, 1, 'third').id, 5);
  assert.equal(stageDisplay(displays.slice(0, 2), 1, 'third'), null);
  assert.equal(stageTimerText({ mode: 'down', seconds: 60, elapsed: 0, startedAt: 0 }, 61000), '-0:01');
  assert.equal(stageTimerText({ mode: 'up', seconds: 60, elapsed: 3600000, startedAt: 0 }, 65000), '1:01:05');
});

test('Stage browser requires approval and returns from pairing, then loses access when revoked', { timeout: 90000 }, async (t) => {
  const { app, page } = await launch(t);
  await page.evaluate(async () => {
    await window.presenter.saveRemoteCode('fictional-stage-code');
    await window.presenter.startRemote('127.0.0.1');
    await window.presenter.startStage({ output: 'link', next: 'stanza', mode: 'down', minutes: 1 });
    await window.presenter.startProjection(null);
  });
  assert.equal((await fetch('http://127.0.0.1:47836/remote/api/stage?known=')).status, 403);
  const opening = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow }) => {
    const phone = new BrowserWindow({ show: false, webPreferences: { partition: 'stage-test-phone', sandbox: true, contextIsolation: true, nodeIntegration: false } });
    void phone.loadURL('http://127.0.0.1:47836/stageview');
  });
  const phone = await opening;
  phone.setDefaultTimeout(10000);
  await phone.getByRole('link', { name: 'Connect this device' }).click();
  await phone.getByLabel('Device name').fill('Stage tablet');
  await phone.getByLabel('Remote code').fill('fictional-stage-code');
  await phone.locator('#connect').click();
  await phone.locator('#waiting').waitFor();
  const request = await until(async () => (await page.evaluate(() => window.presenter.getRemoteStatus())).pending[0], 'Stage approval request missing');
  await page.evaluate((id) => window.presenter.approveRemoteRequest(id, 'view'), request.id);
  await phone.waitForURL('**/stageview');
  await page.evaluate((value) => window.presenter.showSongProjection(value), song);
  await phone.waitForFunction(() => document.querySelector('#live p').textContent.includes('Fictional current stanza'));
  await page.evaluate(() => window.presenter.setStageMessage('Stage only'));
  await phone.waitForFunction(() => document.querySelector('#message p').textContent === 'Stage only');
  assert.equal((await page.evaluate(() => window.presenter.getProjection())).text, 'Fictional current stanza');
  await page.evaluate(() => window.presenter.stopRemote());
  await phone.locator('#lost').waitFor({ state: 'visible' });
  await page.evaluate(async () => {
    await window.presenter.setStageMessage('Updated while disconnected');
    await window.presenter.startRemote('127.0.0.1');
  });
  await phone.waitForFunction(() => document.querySelector('#message p').textContent === 'Updated while disconnected');
  assert.equal(await phone.locator('#lost').isVisible(), false);
  await page.evaluate((id) => window.presenter.revokeRemoteDevice(id), request.id);
  await phone.getByText('This device is not approved for Stage view.').waitFor();
});
