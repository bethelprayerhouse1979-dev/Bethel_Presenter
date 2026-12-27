'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');
const { startFakeObs } = require('./obs-fake-server.cjs');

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

async function until(check, message) {
  const end = Date.now() + 5000;
  while (!check()) {
    if (Date.now() > end) assert.fail(message);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

test('OBS Remote connects, runs the broadcast and offers a quick control over Bible and Songs', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-obs-remote-'));
  const obs = await startFakeObs();
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    page.setDefaultTimeout(8000);
    await navigate(page, 'Bible');
    assert.equal(await page.getByRole('button', { name: /^OBS quick control/ }).count(), 0);
    await navigate(page, 'Home');
    await page.getByRole('button', { name: 'Open OBS Remote' }).click();
    await page.getByLabel('Port').fill(String(obs.port));
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    const scenes = page.getByRole('group', { name: 'OBS scenes' });
    await scenes.waitFor();
    assert.deepEqual(await scenes.getByRole('button').allTextContents(), ['WelcomeLIVE', 'Sermon', 'Closing']);
    await page.getByRole('img', { name: 'OBS live scene' }).waitFor();

    await scenes.getByRole('button', { name: 'Sermon' }).click();
    await scenes.getByRole('button', { name: 'Sermon LIVE' }).waitFor();
    assert.equal(obs.program, 'Sermon');

    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('button', { name: 'Start stream' }).click();
    assert.equal(obs.stream, false);
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Start stream' }).click();
    await page.getByRole('button', { name: 'Stop stream' }).waitFor();
    assert.equal(obs.stream, true);
    await page.getByRole('button', { name: 'Mute Pulpit mic' }).click();
    await until(() => obs.audio['Pulpit mic'].muted, 'The microphone was not muted.');
    await page.getByRole('slider', { name: 'Pulpit mic volume' }).fill('-30');
    await until(() => obs.audio['Pulpit mic'].db === -30, 'The volume was not changed.');
    await page.getByRole('slider', { name: 'Pulpit mic volume' }).fill('-60');
    await until(() => obs.audio['Pulpit mic'].db === -100, 'The lowest fader position was not silent.');
    await page.getByRole('switch', { name: 'Camera' }).click();
    await until(() => obs.items.Sermon[0][1] === false, 'The source was not hidden.');
    obs.rejectNext = 'SetCurrentProgramScene';
    await scenes.getByRole('button', { name: 'Closing' }).click();
    await page.getByRole('alert').filter({ hasText: /^OBS could not do that: Fictional refusal\.$/ }).waitFor();
    assert.equal(obs.program, 'Sermon');

    await navigate(page, 'Songs');
    const handle = page.getByRole('button', { name: 'OBS quick control. Live scene: Sermon' });
    await handle.click();
    const quick = page.getByRole('region', { name: 'OBS scenes' });
    await quick.getByRole('switch', { name: 'Studio Mode' }).click();
    await quick.getByRole('button', { name: 'Sermon LIVE PREVIEW' }).waitFor();
    await quick.getByRole('button', { name: 'Closing' }).click();
    await quick.getByRole('button', { name: 'Closing PREVIEW' }).waitFor();
    assert.equal(obs.program, 'Sermon');
    await quick.getByRole('button', { name: 'Transition Preview to LIVE' }).click();
    await quick.getByRole('button', { name: 'Closing LIVE' }).waitFor();
    assert.equal(obs.program, 'Closing');
    await page.keyboard.press('Escape');
    await quick.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label')?.startsWith('OBS quick control'));

    await navigate(page, 'Bible');
    const box = await page.getByRole('button', { name: /^OBS quick control/ }).boundingBox();
    await page.mouse.move(box.x + 8, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(box.x - 40, box.y + 30, { steps: 4 });
    await page.mouse.up();
    await quick.waitFor();
    await obs.stop();
    await quick.getByText('OBS connection lost. Reconnecting…', { exact: false }).waitFor();
    assert.equal(await quick.getByRole('button', { name: /LIVE/ }).count(), 0);
  } finally {
    if (app) await app.close();
    await obs.stop().catch(() => {});
    await fs.rm(userData, { recursive: true, force: true });
  }
});
