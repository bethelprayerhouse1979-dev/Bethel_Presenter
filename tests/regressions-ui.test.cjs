'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function launch(t) {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-regression-'));
  const executablePath = process.env.BETHEL_TEST_EXECUTABLE;
  const args = [...(executablePath ? [] : [process.env.BETHEL_TEST_APP_DIR || path.join(__dirname, '..')]), `--user-data-dir=${userData}`];
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: undefined };
  const app = await electron.launch({ ...(executablePath ? { executablePath: path.resolve(executablePath) } : {}), args, env });
  t.after(async () => { await app.close(); await fs.rm(userData, { recursive: true, force: true }); });
  const page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  return { app, page, userData, args, env };
}
const song = { title: 'Fictional song', index: 0, appearance: { font: 'baloo', shadow: false }, slides: [{ label: 'Verse 1', text: 'Fictional first verse' }] };

test('a Stage view moved to a screen while it is on shows the current words', { timeout: 60_000 }, async (t) => {
  const { app, page } = await launch(t);
  await app.evaluate(({ screen }) => {
    const main = screen.getPrimaryDisplay();
    const screens = [main, { ...main, id: 9002, label: 'Fictional stage screen' }];
    screen.getAllDisplays = () => screens;
  });
  const start = (output) => page.evaluate((value) => window.presenter.startStage({ output: value, next: 'stanza', mode: 'down', minutes: 5 }), output);
  await page.evaluate((value) => window.presenter.startProjection(null).then(() => window.presenter.showSongProjection(value)), song);
  await start('link');
  const opened = app.waitForEvent('window');
  await start('second');
  const stage = await opened;
  stage.setDefaultTimeout(4000);
  await stage.locator('#live').getByText('Fictional first verse').waitFor();
  await stage.locator('#timer').getByText('5:00').waitFor();
});

test('opening and closing Bible settings keeps the chapter being read', { timeout: 60_000 }, async (t) => {
  const { page } = await launch(t);
  await page.getByRole('button', { name: 'Open Bible', exact: true }).click();
  await page.getByRole('button', { name: 'Chapter 3', exact: true }).click();
  await page.getByRole('button', { name: 'Bible settings', exact: true }).click();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Close Bible settings' }).click();
  await page.waitForTimeout(700);
  assert.equal(await page.getByRole('button', { name: 'Chapter 3', exact: true }).getAttribute('aria-pressed'), 'true');
});

test('a second copy closes itself and leaves the first one running', { timeout: 60_000 }, async (t) => {
  const { app, page, args, env } = await launch(t);
  const second = spawn(await app.evaluate(() => process.execPath), args, { env, stdio: 'ignore' });
  const closed = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 15_000);
    second.once('exit', () => { clearTimeout(timer); resolve(true); });
  });
  if (!closed) second.kill();
  assert.equal(closed, true);
  assert.equal((await page.evaluate(() => window.presenter.getSongs())).generation, 0);
});

test('missing OBS artwork keeps the output hidden instead of flashing the text', { timeout: 60_000 }, async (t) => {
  const { app, page, userData } = await launch(t);
  const image = path.join(__dirname, '..', 'public', 'obs-artwork', 'a1.png');
  await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); }, image);
  const id = await page.evaluate(async (value) => {
    const artwork = await window.presenter.importObsArtwork();
    const settings = await window.presenter.getObsSettings();
    await window.presenter.saveObsSettings('A1', { ...settings.outputs.A1, graphic: artwork.id, graphicName: artwork.name }, settings.revision);
    await window.presenter.saveRemoteCode('fictional-code');
    await window.presenter.startRemote('127.0.0.1');
    await window.presenter.startProjection(null);
    await window.presenter.showSongProjection(value);
    return artwork.id;
  }, song);
  const file = path.join(userData, 'obs', 'artwork', `${id}.png`);
  await fs.rename(file, `${file}.away`);
  const opened = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow }) => { void new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } }).loadURL('http://127.0.0.1:47836/a1'); });
  const output = await opened;
  output.setDefaultTimeout(8000);
  await output.waitForFunction(() => document.title === 'OBS output · artwork unavailable');
  const shown = await output.evaluate(() => new Promise((resolve) => {
    const box = document.getElementById('output');
    let count = 0;
    new MutationObserver(() => { if (!box.hidden) count += 1; }).observe(box, { attributes: true });
    setTimeout(() => resolve(count), 2500);
  }));
  assert.equal(shown, 0);
  assert.equal((await page.evaluate(() => window.presenter.getRemoteStatus())).error, null);
  await fs.rename(`${file}.away`, file);
  await output.waitForFunction(() => !document.getElementById('output').hidden && document.getElementById('artwork').naturalWidth > 0);
});

test('the Bible reference on an OBS output can be made larger', { timeout: 60_000 }, async (t) => {
  const { app, page } = await launch(t);
  await page.evaluate(async () => {
    await window.presenter.saveRemoteCode('fictional-code');
    await window.presenter.startRemote('127.0.0.1');
    await window.presenter.startProjection(null);
  });
  await page.getByRole('button', { name: 'Open Bible', exact: true }).click();
  await page.getByRole('button', { name: 'Select verse 1', exact: true }).click();
  const opened = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow }) => { void new BrowserWindow({ show: false, width: 1280, height: 720, webPreferences: { backgroundThrottling: false } }).loadURL('http://127.0.0.1:47836/c1'); });
  const output = await opened;
  output.setDefaultTimeout(8000);
  const near = (size) => output.waitForFunction((value) => {
    const reference = document.getElementById('reference');
    return !document.getElementById('output').hidden && reference.textContent &&
      Math.abs(parseFloat(getComputedStyle(reference).fontSize) / document.getElementById('output').clientWidth * 100 - value) < 0.05;
  }, size);
  await near(1.1);

  await page.getByRole('button', { name: 'Navigation menu' }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Remote' }).click();
  const outputs = page.getByRole('region', { name: 'OBS output configuration' });
  await outputs.getByRole('combobox', { name: 'Output', exact: true }).selectOption('C1');
  const slider = outputs.getByLabel(/Bible reference \/ song label size/);
  assert.equal(await slider.inputValue(), '1.1');
  await slider.fill('2.5');
  await outputs.getByRole('button', { name: 'Apply draft' }).click();
  await near(2.5);

  const saved = () => page.evaluate(() => window.presenter.getObsSettings());
  assert.equal((await saved()).outputs.C1.referenceSize, 2.5);
  assert.match(await page.evaluate(async () => {
    const settings = await window.presenter.getObsSettings();
    return window.presenter.saveObsSettings('C1', { ...settings.outputs.C1, referenceSize: 9 }, settings.revision).then(() => 'saved', String);
  }), /Invalid OBS output settings/);
  await slider.fill('1.1');
  await outputs.getByRole('button', { name: 'Apply draft' }).click();
  await near(1.1);
  assert.equal('referenceSize' in (await saved()).outputs.C1, false);
});

test('the Stage View page shows a QR code for its link', { timeout: 60_000 }, async (t) => {
  const { page } = await launch(t);
  await page.evaluate(async () => {
    await window.presenter.saveRemoteCode('fictional-code');
    await window.presenter.startRemote('127.0.0.1');
    await window.presenter.startStage({ output: 'link', next: 'stanza', mode: 'down', minutes: 5 });
  });
  await page.getByRole('button', { name: 'Open Stage View' }).click();
  await page.getByRole('button', { name: 'Show QR' }).click();
  await page.getByRole('img', { name: 'QR code for the stage address' }).waitFor();
});
