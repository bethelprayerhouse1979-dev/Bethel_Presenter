'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function launch(t) {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-stage-'));
  const executablePath = process.env.BETHEL_TEST_EXECUTABLE;
  const app = await electron.launch({
    ...(executablePath ? { executablePath: path.resolve(executablePath) } : {}),
    args: [...(executablePath ? [] : [process.env.BETHEL_TEST_APP_DIR || path.join(__dirname, '..')]), `--user-data-dir=${userData}`],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined },
  });
  t.after(async () => { await app.close(); await fs.rm(userData, { recursive: true, force: true }); });
  const page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  return { app, page };
}
const song = { title: 'Fictional song', index: 0, appearance: { font: 'baloo', shadow: false },
  slides: [{ label: 'Verse 1', text: 'Fictional first verse' }, { label: 'Chorus', text: 'Chorus opening\nChorus ending' }] };

test('stage view shows on a chosen extra screen and falls back to the link', { timeout: 60_000 }, async (t) => {
  const { app, page } = await launch(t);
  await page.getByRole('button', { name: 'Open Stage View' }).click();
  assert.equal(await page.getByRole('radio', { name: /Second screen \+ link/ }).isDisabled(), true);
  await app.evaluate(({ screen }) => {
    const main = screen.getPrimaryDisplay();
    global.fictionalScreens = [main, { ...main, id: 9002, label: 'Fictional hall screen' }, { ...main, id: 9003, label: 'Fictional stage screen' }];
    screen.getAllDisplays = () => global.fictionalScreens;
    screen.emit('display-added', {}, global.fictionalScreens[1]);
  });
  await page.getByText(/Fictional stage screen/).waitFor();
  await page.evaluate(() => window.presenter.startProjection(9002));
  await page.getByText(/Fictional hall screen · used by the projector/).waitFor();
  assert.equal(await page.getByRole('radio', { name: /Second screen \+ link/ }).isDisabled(), true);
  assert.match(await page.evaluate(() => window.presenter.startStage({ output: 'second', next: 'stanza', mode: 'down', minutes: 5 }).catch(String)), /projector is using/);

  await page.getByRole('radio', { name: /Third screen \+ link/ }).check();
  const opened = app.waitForEvent('window');
  await page.getByRole('switch', { name: 'Enable Stage view' }).click();
  const stage = await opened;
  stage.setDefaultTimeout(8000);
  await stage.locator('#timer').getByText('30:00').waitFor();
  await page.evaluate((value) => window.presenter.showSongProjection(value), song);
  await stage.locator('#live').getByText('Fictional first verse').waitFor();
  assert.equal(await stage.locator('#next p').textContent(), 'Chorus opening\nChorus ending');
  await page.getByLabel('Next part of a song').selectOption('line');
  await stage.waitForFunction(() => document.querySelector('#next p').textContent === 'Chorus opening');

  await page.getByRole('button', { name: 'Timer and quick type' }).click();
  const input = page.getByLabel('Quick type');
  await input.pressSequentially('Two');
  await stage.waitForFunction(() => document.querySelector('#message p').textContent === 'Two');
  assert.equal(await page.evaluate(async () => (await window.presenter.getProjection()).text), 'Fictional first verse');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await stage.waitForFunction(() => document.getElementById('timer').textContent.startsWith('29:'));
  await page.getByRole('button', { name: 'Clear message' }).click();
  await stage.waitForFunction(() => document.getElementById('stage').dataset.message === 'none');
  await page.keyboard.press('Escape');
  await page.evaluate(async () => { await window.presenter.saveRemoteCode('fictional-stage-code'); await window.presenter.startRemote('127.0.0.1'); });
  await page.getByRole('button', { name: 'Phone chat', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Stage view controls', exact: true }).click();
  await page.getByRole('region', { name: 'Stage view' }).getByLabel('Quick type').waitFor();
  await page.getByRole('button', { name: 'Phone chat', exact: true }).click();
  await page.getByRole('region', { name: 'Phone chat' }).waitFor();
  await page.getByRole('button', { name: 'Stage view controls', exact: true }).waitFor();

  await page.evaluate(() => window.presenter.stopProjection());
  assert.match(await page.evaluate(() => window.presenter.startProjection(9003).catch(String)), /Stage view is using this screen/);
  const closed = stage.waitForEvent('close');
  await app.evaluate(({ screen }) => { const [gone] = global.fictionalScreens.splice(2, 1); screen.emit('display-removed', {}, gone); });
  await closed;
  await page.getByText(/stage screen disconnected\. Stage view continues on the link only/).first().waitFor();
  assert.equal(await page.getByRole('radio', { name: /Link only/ }).isChecked(), true);
  // On a small screen the open chat panel covers the switch.
  await page.getByRole('button', { name: 'Close phone chat' }).click();
  await page.getByRole('switch', { name: 'Enable Stage view' }).click();
  await page.waitForFunction(async () => !(await window.presenter.getStage()).enabled);
});

test('a device is approved once and then follows the stage link', { timeout: 60_000 }, async (t) => {
  const { app, page } = await launch(t);
  await page.getByRole('button', { name: 'Open Stage View' }).click();
  await page.getByRole('switch', { name: 'Enable Stage view' }).click();
  await page.getByText('Turn on Presenter Remote on the Home page. The link needs it.').waitFor();
  await page.evaluate(async () => { await window.presenter.saveRemoteCode('fictional-stage-code'); await window.presenter.startRemote('127.0.0.1'); });
  await page.getByText('http://127.0.0.1:47836/stageview').waitFor();
  await page.getByRole('button', { name: 'Show QR' }).click();
  await page.getByRole('img', { name: 'QR code for the remote address' }).waitFor();
  const opened = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow }) => {
    const window = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, partition: 'fictional-tablet' } });
    void window.loadURL('http://127.0.0.1:47836/stageview');
  });
  const tablet = await opened;
  await tablet.setViewportSize({ width: 1024, height: 700 });
  tablet.setDefaultTimeout(8000);
  await tablet.getByRole('link', { name: 'Connect this device' }).click();
  await tablet.getByLabel('Device name').fill('Fictional tablet');
  await tablet.getByLabel('Remote code').fill('fictional-stage-code');
  await tablet.getByRole('button', { name: 'Request access' }).click();
  await tablet.getByRole('heading', { name: 'Waiting for approval' }).waitFor();
  await page.evaluate(async () => { const next = await window.presenter.getRemoteStatus(); await window.presenter.approveRemoteRequest(next.pending[0].id, 'view'); });
  await tablet.waitForURL('**/stageview');
  await tablet.locator('#timer').getByText('30:00').waitFor();
  await page.evaluate(async (value) => { await window.presenter.startProjection(null); await window.presenter.showSongProjection(value); await window.presenter.setStageMessage('முடிக்கவும் <b>now</b>'); }, song);
  await tablet.locator('#live').getByText('Fictional first verse').waitFor();
  await tablet.locator('#message').getByText('முடிக்கவும் <b>now</b>').waitFor();
  await page.evaluate(() => window.presenter.stopRemote());
  await tablet.getByText('Connection lost. Showing the last screen.').waitFor();
  assert.equal(await tablet.locator('#live p').textContent(), 'Fictional first verse');
  await page.evaluate(() => window.presenter.startRemote('127.0.0.1'));
  await tablet.locator('#lost').waitFor({ state: 'hidden' });
  await page.getByRole('switch', { name: 'Enable Stage view' }).click();
  await tablet.getByText(/Stage view is off/).waitFor();
});
