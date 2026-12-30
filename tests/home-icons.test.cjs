'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function launch(t) {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-icons-test-'));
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

test('Home icons keep moving unless Settings or reduced motion turns them off', { timeout: 60_000 }, async (t) => {
  const { page } = await launch(t);
  const moving = () => page.evaluate(() => new Set(document.getAnimations().filter((item) => item.animationName?.startsWith('icon-') && item.playState === 'running')
    .map((item) => item.effect.target.closest('.home-card'))).size);
  const open = async (name) => {
    await page.getByRole('button', { name: 'Navigation menu' }).click();
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name, exact: true }).click();
  };
  const choice = page.getByRole('checkbox', { name: 'Animate the Home icons' });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Open Bible' }).waitFor();
  await page.waitForTimeout(1500);
  assert.equal(await moving(), 11);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await moving(), 0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  await open('Settings');
  await choice.uncheck();
  await open('Home');
  await page.getByRole('button', { name: 'Open Bible' }).focus();
  assert.equal(await moving(), 0);
  await page.reload();
  await page.getByRole('button', { name: 'Open Bible' }).waitFor();
  assert.equal(await moving(), 0);
  await open('Settings');
  await choice.check();
  await open('Home');
  assert.equal(await moving(), 11);
});
