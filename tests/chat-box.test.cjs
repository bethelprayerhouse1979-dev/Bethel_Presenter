'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function launch(t) {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-chat-box-test-'));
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

test('Chat always opens its box, and Controls never covers a page it opens', { timeout: 60_000 }, async (t) => {
  const { page } = await launch(t);
  const controls = page.getByRole('region', { name: 'Controls', exact: true });
  const box = page.getByRole('region', { name: 'Chat box' });
  const tile = async (name) => { await page.locator('.qb-handle').click(); await controls.getByRole('button', { name }).click(); };
  const running = () => page.evaluate(async () => (await window.presenter.getChatStatus()).running);

  await page.getByRole('button', { name: 'Chats', exact: true }).click();
  await box.getByText('Chat is not set up yet').waitFor();
  await page.getByRole('button', { name: 'Chats', exact: true }).click();
  assert.equal(await box.count(), 0);

  await tile(/^Chat /);
  await box.getByText('Chat is not set up yet').waitFor();
  assert.equal(await controls.count(), 0);
  await box.getByRole('button', { name: 'Set up Chat' }).click();
  await page.getByRole('heading', { name: 'User Management' }).waitFor();
  assert.equal(await box.count(), 0);

  const code = page.getByLabel('Separate chat code');
  await page.evaluate(() => window.presenter.saveRemoteCode('fictional-remote-code'));
  await page.getByLabel('Network address').selectOption('127.0.0.1');
  await code.fill('fictional-remote-code');
  await page.getByRole('button', { name: 'Turn Chat on' }).click();
  await page.getByRole('alert').getByText(/must be different from the Remote code/).waitFor();
  assert.equal(await running(), false);
  await code.fill('fictional-typed-code');
  await page.getByRole('button', { name: 'Turn Chat on' }).click();
  await page.getByRole('button', { name: 'Turn Chat off' }).waitFor();
  assert.equal(await running(), true);
  assert.equal(await code.inputValue(), '');
  await page.getByRole('button', { name: 'Turn Chat off' }).click();
  await page.getByRole('button', { name: 'Turn Chat on' }).waitFor();

  await tile(/^Remote /);
  await page.getByRole('tab', { name: 'Remote', selected: true }).waitFor();
  assert.equal(await controls.count(), 0);

  await page.evaluate(() => { localStorage.setItem('bethel-presenter-chat-address', '127.0.0.1'); return window.presenter.saveChatCode('fictional-chat-code'); });
  await page.getByRole('button', { name: 'Bethel Presenter · Home' }).click();
  await page.getByRole('button', { name: 'Open Chat', exact: true }).click();
  await box.getByRole('button', { name: 'Turn Chat on' }).click();
  await box.getByText('Chat is on').waitFor();
  assert.equal(await running(), true);
  await box.getByRole('button', { name: 'Close chat list' }).click();
  await tile(/^Chat on/);
  await box.getByText('No groups yet.').waitFor();
  assert.equal(await running(), true);
  await box.getByRole('button', { name: 'Turn Chat off' }).click();
  await box.getByText('Chat is off').waitFor();
  assert.equal(await running(), false);
  await page.keyboard.press('Escape');
  await box.waitFor({ state: 'detached' });
});
