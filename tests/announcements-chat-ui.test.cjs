'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

function options(userData) {
  const executablePath = process.env.BETHEL_TEST_EXECUTABLE;
  return {
    ...(executablePath ? { executablePath: path.resolve(executablePath) } : {}),
    args: [...(executablePath ? [] : [process.env.BETHEL_TEST_APP_DIR || path.join(__dirname, '..')]), `--user-data-dir=${userData}`],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined },
  };
}
async function navigate(page, name) {
  await page.getByRole('button', { name: 'Navigation menu' }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name, exact: true }).click();
}

test('saved announcements work offline and go Live as slides', { timeout: 60_000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-announcements-'));
  const notice = { id: '00000000-0000-4000-8000-000000000001', titleEn: 'Fictional youth meeting', titleTa: 'கற்பனை இளைஞர் கூட்டம்', bodyEn: 'Bring a friend.', bodyTa: 'நண்பரை அழைத்து வாருங்கள்.',
    showFrom: null, showUntil: null, eventStartsOn: '2099-01-04', eventEndsOn: null, eventStartTime: '18:00', eventEndTime: null, venueEn: 'Main hall', venueTa: null, allBranches: true };
  let app;
  try {
    await fs.mkdir(path.join(userData, 'announcements'));
    await fs.writeFile(path.join(userData, 'announcements', 'library.json'), JSON.stringify({ version: 1, syncedAt: '2026-12-27T08:00:00.000Z', branchName: 'Example branch',
      announcements: [notice, { ...notice, id: '00000000-0000-4000-8000-000000000002', titleEn: 'Old fictional notice', eventStartsOn: '2020-01-01' }] }));
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    page.setDefaultTimeout(8000);
    await page.getByRole('button', { name: 'Open Announcements' }).click();
    await page.getByRole('button', { name: 'Set up website sync' }).waitFor();
    assert.equal(await page.getByRole('button', { name: /Old fictional notice/ }).isVisible(), false);
    await page.getByRole('button', { name: /Fictional youth meeting/ }).click();
    const live = page.getByRole('button', { name: 'Go Live', exact: true });
    assert.equal(await live.isDisabled(), true);
    await page.evaluate(() => window.presenter.startProjection(null));
    await live.click();
    await page.getByRole('button', { name: 'This slide is LIVE' }).waitFor();
    let state = await page.evaluate(() => window.presenter.getProjection());
    assert.match(state.text, /^Fictional youth meeting\nகற்பனை இளைஞர் கூட்டம்\n[^\n]*2099\n6:00 PM\nMain hall$/);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.waitForFunction(async () => (await window.presenter.getProjection()).text === 'Bring a friend.');
    await page.getByLabel('Language').selectOption('ta');
    state = await page.evaluate(() => window.presenter.getProjection());
    assert.equal(state.text, 'Bring a friend.');
    await page.getByRole('button', { name: 'Go Live', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Set up website sync' }).click();
    await page.getByLabel('Website address').waitFor();
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('phone and PC can chat from any page without changing Live', { timeout: 60_000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-chat-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    page.setDefaultTimeout(8000);
    assert.equal(await page.getByRole('button', { name: /^Phone chat/ }).count(), 0);
    const status = await page.evaluate(async () => { await window.presenter.saveRemoteCode('fictional-chat-code'); return window.presenter.startRemote('127.0.0.1'); });
    const opened = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, url) => {
      const window = new BrowserWindow({ show: false, width: 400, height: 780, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, partition: 'fictional-phone' } });
      void window.loadURL(url);
    }, status.url);
    const phone = await opened;
    await phone.setViewportSize({ width: 390, height: 780 });
    phone.setDefaultTimeout(8000);
    await phone.getByLabel('Device name').fill('Fictional phone');
    await phone.getByLabel('Remote code').fill('fictional-chat-code');
    await phone.getByRole('button', { name: 'Request access' }).click();
    await phone.getByRole('heading', { name: 'Waiting for approval' }).waitFor();
    assert.equal(await phone.getByRole('button', { name: 'Chat', exact: true }).isVisible(), false);
    await page.evaluate(async () => { const next = await window.presenter.getRemoteStatus(); await window.presenter.approveRemoteRequest(next.pending[0].id, 'view'); });

    await phone.getByRole('button', { name: 'Chat', exact: true }).click();
    await phone.getByRole('button', { name: 'Next slide please' }).click();
    await phone.getByLabel('Messages').getByText('Next slide please').waitFor();
    await phone.getByRole('button', { name: 'Close chat' }).click();
    await navigate(page, 'Songs');
    await page.getByRole('button', { name: 'Phone chat, 1 unread' }).click();
    const chat = page.getByRole('region', { name: 'Phone chat' });
    await chat.getByText('Next slide please').waitFor();
    await chat.getByText('Connected: Fictional phone').waitFor();
    await chat.getByLabel('Message to phones').fill('<b>One moment</b>');
    await page.keyboard.press('Enter');
    await phone.getByRole('button', { name: 'Presenter: <b>One moment</b>' }).click();
    await phone.getByLabel('Messages').getByText('<b>One moment</b>').waitFor();
    await phone.getByLabel('Message', { exact: true }).fill('நன்றி');
    await phone.getByRole('button', { name: 'Send' }).click();
    await chat.getByText('நன்றி').waitFor();
    assert.equal(await chat.getByLabel('Message to phones').inputValue(), '');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Phone chat', exact: true }).waitFor();
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).status, 'stopped');
    await page.evaluate(async () => { const next = await window.presenter.getRemoteStatus(); await window.presenter.revokeRemoteDevice(next.devices[0].id); });
    await phone.getByRole('heading', { name: 'Connect this device' }).waitFor();
    assert.equal(await phone.locator('#chat-messages li').count(), 0);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});
