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

test('home cards navigate and Remote remembers the selected network without starting automatically', { timeout: 90000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-home-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    let page = await app.firstWindow();
    await page.getByRole('heading', { name: 'Serve the LORD with gladness.' }).waitFor();
    await page.getByRole('button', { name: 'Open Songs' }).click();
    await page.getByRole('region', { name: 'Song library' }).waitFor();
    await navigate(page, 'Home');
    await page.getByRole('heading', { name: 'OBS Remote' }).waitFor();
    await page.getByRole('heading', { name: 'Bethel Announcements' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Open OBS Remote' }).count(), 1);
    await page.getByRole('button', { name: 'Open Stream overlays and Mirror' }).click();
    await page.getByRole('heading', { name: 'Remote access' }).waitFor();
    await page.getByLabel('Set code', { exact: true }).fill('fictional-home-code');
    await page.getByLabel('Confirm code').fill('fictional-home-code');
    await page.getByRole('button', { name: 'Save code' }).click();
    await page.getByText('Code saved. Any previously approved devices must reconnect and be approved again.').waitFor();
    await navigate(page, 'Home');
    const remoteSwitch = page.getByRole('switch', { name: 'Enable Remote' });
    await remoteSwitch.click();
    await page.getByText('Choose an available network address before starting Remote.').waitFor();
    await page.getByLabel('Network address').selectOption('127.0.0.1');
    await remoteSwitch.click();
    await page.getByText('Remote enabled').waitFor();
    await page.getByText('This address works only on this PC.').waitFor();
    assert.equal(await page.getByRole('button', { name: 'QR code' }).count(), 0);
    page.once('dialog', (dialog) => dialog.accept());
    await remoteSwitch.click();
    await page.getByRole('button', { name: 'Remote connection: Off' }).waitFor();
    await app.close();
    app = await electron.launch(options(userData));
    page = await app.firstWindow();
    await page.getByRole('button', { name: 'Remote connection: Off' }).click();
    await page.waitForFunction(() => document.querySelector('.home-address select')?.value === '127.0.0.1');
    assert.equal(await page.getByLabel('Network address').inputValue(), '127.0.0.1');
    assert.equal((await page.evaluate(() => window.presenter.getRemoteStatus())).running, false);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 }).catch(() => undefined);
  }
});

test('remote code is protected and persists without enabling a service', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-remote-code-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    let page = await app.firstWindow();
    await navigate(page, 'Settings');
    await page.getByRole('tab', { name: 'Remote' }).click();
    await page.getByText('No remote code is saved.').waitFor();
    await page.getByLabel('Set code', { exact: true }).fill('fictional-code-one');
    await page.getByLabel('Confirm code').fill('fictional-code-one');
    await page.getByRole('button', { name: 'Save code' }).click();
    await page.getByText('Code saved. Any previously approved devices must reconnect and be approved again.').waitFor();
    const stored = await fs.readFile(path.join(userData, 'remote-access', 'access.bin'));
    assert.equal(stored.includes(Buffer.from('fictional-code-one')), false);
    await app.close();
    app = await electron.launch(options(userData));
    page = await app.firstWindow();
    await navigate(page, 'Settings');
    await page.getByRole('tab', { name: 'Remote' }).click();
    await page.getByText('A remote code is saved on this Windows account.').waitFor();
    await page.getByLabel('New code').fill('fictional-code-two');
    await page.getByLabel('Confirm code').fill('different');
    await page.getByRole('button', { name: 'Save code' }).click();
    await page.getByText('The codes do not match.').waitFor();
    assert.deepEqual(await fs.readFile(path.join(userData, 'remote-access', 'access.bin')), stored);
    await page.getByLabel('Confirm code').fill('fictional-code-two');
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Save code' }).click();
    await page.getByText('Code saved. Any previously approved devices must reconnect and be approved again.').waitFor();
    const updated = await fs.readFile(path.join(userData, 'remote-access', 'access.bin'));
    assert.notDeepEqual(updated, stored);
    assert.equal(updated.includes(Buffer.from('fictional-code-two')), false);
    await app.close();
    app = await electron.launch(options(userData));
    assert.equal(await (await app.firstWindow()).evaluate(() => window.presenter.remoteCodeConfigured()), true);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('OBS mock separates Bible languages and restores only the selected draft', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-obs-mock-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    await app.firstWindow();
    const mockWindow = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, file) => {
      const window = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
      void window.loadFile(file);
    }, path.join(__dirname, '..', 'mockups', 'remote-obs-setup.html'));
    const mock = await mockWindow;
    await mock.setViewportSize({ width: 1440, height: 900 });
    await mock.locator('.slot').filter({ hasText: 'B2 output' }).click();
    await mock.getByLabel('Bible verse languages').selectOption('secondary');
    assert.equal(await mock.locator('#sample-primary').textContent(), '');
    assert.equal(await mock.locator('#sample-secondary').textContent(), 'Second language or translation');
    await mock.getByRole('button', { name: 'Song sample' }).click();
    assert.equal(await mock.locator('#sample-primary').textContent(), 'A song line appears here.\nA second sample song line');
    await mock.getByRole('button', { name: 'Apply draft' }).click();
    await mock.getByRole('button', { name: 'Restore defaults' }).click();
    assert.equal(await mock.getByLabel('Bible verse languages').inputValue(), 'both');
    await mock.getByRole('button', { name: 'Discard draft' }).click();
    assert.equal(await mock.getByLabel('Bible verse languages').inputValue(), 'secondary');
    await mock.getByRole('button', { name: 'Restore defaults' }).click();
    await mock.getByRole('button', { name: 'Apply draft' }).click();
    await mock.locator('.slot').filter({ hasText: 'A1 output' }).click();
    assert.equal(await mock.getByLabel('Bible verse languages').inputValue(), 'both');
    await mock.locator('.slot').filter({ hasText: 'B2 output' }).click();
    assert.equal(await mock.getByLabel('Bible verse languages').inputValue(), 'both');
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('local remote approval, viewing, persistence and revocation', { timeout: 90000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-remote-service-'));
  let app;
  try {
    const song = { id: 'remote-song', origin: 'local', website: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
      local: { title: 'Fictional scheduled song', titleTamil: null, author: null, copyright: null,
        slides: [{ kind: 'Verse', label: 'Verse 1', text: 'Fictional remote lyrics' }] } };
    await fs.mkdir(path.join(userData, 'songs'), { recursive: true });
    await fs.writeFile(path.join(userData, 'songs', 'library.json'),
      JSON.stringify({ version: 1, generation: 1, songs: [song], schedule: [song.id] }));
    app = await electron.launch(options(userData));
    let page = await app.firstWindow();
    await navigate(page, 'Settings');
    await page.getByRole('tab', { name: 'Remote' }).click();
    await page.getByText('No remote code is saved.').waitFor();
    await page.getByLabel('Set code', { exact: true }).fill('fictional-test-code');
    await page.getByLabel('Confirm code').fill('fictional-test-code');
    await page.getByRole('button', { name: 'Save code' }).click();
    await page.getByText('Code saved. Any previously approved devices must reconnect and be approved again.').waitFor();
    await page.getByLabel('Network address').selectOption('127.0.0.1');
    assert.equal(await page.getByRole('img', { name: 'QR code for the remote address' }).count(), 0);
    await page.getByRole('button', { name: 'Start Remote' }).click();
    await page.getByText('Remote service started. Approve devices below.').waitFor();
    await page.getByText("A phone cannot use the loopback address.", { exact: false }).waitFor();
    assert.equal(await page.getByRole('img', { name: 'QR code for the remote address' }).count(), 0);
    const status = await page.evaluate(() => window.presenter.getRemoteStatus());
    const origin = new URL(status.url).origin;
    assert.equal(new URL(status.url).hostname, '127.0.0.1');
    assert.equal((await fetch(`${origin}/remote`)).status, 200);
    assert.equal((await fetch(`${origin}/remote/api/live`)).status, 403);
    const request = (code, originHeader = origin) => fetch(`${origin}/remote/api/connect`, {
      method: 'POST', headers: { Origin: originHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Fictional phone', code }),
    });
    assert.equal((await request('wrong-code')).status, 403);
    assert.equal((await request('fictional-test-code', 'http://example.invalid')).status, 403);
    const connect = await request('fictional-test-code');
    assert.equal(connect.status, 200);
    const cookie = connect.headers.get('set-cookie').split(';')[0];
    const session = () => fetch(`${origin}/remote/api/session`, { headers: { Cookie: cookie } });
    assert.equal((await (await session()).json()).state, 'pending');
    await page.getByText('Fictional phone', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'View only', exact: true }).click();
    await page.getByText('Device approved for viewing.').waitFor();
    assert.equal((await (await session()).json()).role, 'view');
    const authorized = { headers: { Cookie: cookie } };
    assert.equal((await fetch(`${origin}/remote/api/bible`)).status, 403);
    const bible = await (await fetch(`${origin}/remote/api/bible`, authorized)).json();
    assert.ok(bible.books.length > 0);
    const schedule = await (await fetch(`${origin}/remote/api/schedule`, authorized)).json();
    assert.deepEqual(schedule.songs.map((item) => item.title), ['Fictional scheduled song']);
    assert.equal((await fetch(`${origin}/remote/api/song?id=remote-song&generation=0`, authorized)).status, 409);

    const phoneWindow = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, url) => {
      const window = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
      void window.loadURL(url);
    }, status.url);
    const phone = await phoneWindow;
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.getByLabel('Device name').fill('Fictional browser');
    await phone.getByLabel('Remote code').fill('fictional-test-code');
    await phone.getByRole('button', { name: 'Request access' }).click();
    await page.getByText('Fictional browser', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'View only', exact: true }).click();
    await phone.getByText('Approved for viewing').waitFor();
    let releaseChapters;
    let markIntercepted;
    let markDelivered;
    const chapterGate = new Promise((resolve) => { releaseChapters = resolve; });
    const chapterIntercepted = new Promise((resolve) => { markIntercepted = resolve; });
    const chapterDelivered = new Promise((resolve) => { markDelivered = resolve; });
    await phone.route('**/remote/api/chapters?*', async (route) => {
      const response = await route.fetch();
      markIntercepted();
      await chapterGate;
      await route.fulfill({ response });
      markDelivered();
    });
    await phone.locator('#books button').first().click();
    await chapterIntercepted;
    await phone.getByRole('button', { name: 'Reload books' }).click();
    await phone.locator('#books button').first().waitFor();
    releaseChapters();
    await chapterDelivered;
    await phone.waitForTimeout(100);
    assert.equal(await phone.locator('#chapters button').count(), 0);
    await phone.unroute('**/remote/api/chapters?*');
    await phone.locator('#books button').first().click();
    await phone.locator('#chapters button').first().click();
    await phone.locator('#verses button').first().click();
    assert.notEqual(await phone.locator('#preview-primary').textContent(), '');
    await phone.getByRole('button', { name: 'Songs', exact: true }).click();
    await phone.getByRole('button', { name: 'Schedule', exact: true }).click();
    await phone.getByRole('button', { name: 'Fictional scheduled song' }).click();
    await phone.getByText('Fictional remote lyrics').waitFor();
    await phone.reload();
    await phone.getByText('Approved for viewing').waitFor();
    await phone.getByRole('button', { name: 'Songs', exact: true }).click();
    await phone.getByRole('button', { name: 'Schedule', exact: true }).click();
    await phone.getByRole('button', { name: 'Fictional scheduled song' }).click();
    await phone.getByText('Fictional remote lyrics').waitFor();
    await phone.getByRole('button', { name: 'Bible', exact: true }).click();
    await phone.getByRole('button', { name: 'Reload books' }).click();
    await phone.locator('#books button').first().waitFor();
    const output = await openOutput(app, page);
    await page.getByRole('tab', { name: 'Display', exact: true }).click();
    await page.getByLabel('Practice text').fill('Fictional remote output');
    await page.getByRole('button', { name: 'Show practice slide Live' }).click();
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Fictional remote output');
    const live = await fetch(`${origin}/remote/api/live`, { headers: { Cookie: cookie } });
    assert.equal((await live.json()).text, 'Fictional remote output');
    await phone.getByRole('button', { name: 'Recent', exact: true }).click();
    await phone.getByText('No recent references yet.').waitFor();
    await page.evaluate(({ primaryId, secondaryId }) => window.presenter.showBibleProjection({
      text: 'Fictional Bible output', reference: 'Fictional 1:1', primaryId, secondaryId,
      appearance: { font: 'baloo', shadow: false }, location: { book: 1, chapter: 1, verse: 1 },
    }), bible);
    await page.waitForFunction(async () => (await window.presenter.getRecentBibleReferences()).length === 1);
    await phone.getByText('Recent references changed. Refresh to see the latest list.').waitFor();
    assert.equal(await phone.getByRole('button', { name: 'Fictional 1:1' }).count(), 0);
    await phone.locator('#reload-recent').click();
    await phone.getByRole('button', { name: 'Fictional 1:1' }).click();
    await phone.waitForFunction(() => document.getElementById('preview-reference')?.textContent.includes('1:1'));
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).bible.text, 'Fictional Bible output');
    await page.getByRole('tab', { name: 'Remote', exact: true }).click();
    await page.getByRole('button', { name: 'Stop Remote' }).click();
    await page.getByRole('button', { name: 'Start Remote' }).click();
    assert.equal((await (await session()).json()).role, 'view');
    await app.close();
    app = await electron.launch(options(userData));
    page = await app.firstWindow();
    await navigate(page, 'Settings');
    await page.getByRole('tab', { name: 'Remote' }).click();
    await page.getByLabel('Network address').selectOption('127.0.0.1');
    await page.getByRole('button', { name: 'Start Remote' }).click();
    await page.getByText('Remote service started. Approve devices below.').waitFor();
    assert.equal((await (await session()).json()).role, 'view');
    await page.getByLabel('New code').fill('fictional-new-code');
    await page.getByLabel('Confirm code').fill('fictional-new-code');
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Save code' }).click();
    await page.getByText('Code saved. Any previously approved devices must reconnect and be approved again.').waitFor();
    assert.equal((await (await session()).json()).state, 'unpaired');
    assert.equal((await fetch(`${origin}/remote/api/live`, { headers: { Cookie: cookie } })).status, 403);
    await page.getByRole('button', { name: 'Stop Remote' }).click();
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('remote Live enforces permissions, current settings and schedule versions', { timeout: 120000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-remote-live-'));
  let app;
  try {
    const song = { id: 'remote-live-song', origin: 'local', website: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
      local: { title: 'Fictional Live song', titleTamil: null, author: null, copyright: null,
        slides: [{ kind: 'Verse', label: 'Verse 1', text: 'First fictional verse' }, { kind: 'Chorus', label: 'Chorus', text: 'Fictional chorus' }] } };
    await fs.mkdir(path.join(userData, 'songs'), { recursive: true });
    await fs.writeFile(path.join(userData, 'songs', 'library.json'),
      JSON.stringify({ version: 1, generation: 1, songs: [song], schedule: [song.id] }));
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await navigate(page, 'Bible');
    await page.evaluate(() => window.presenter.saveRemoteCode('fictional-live-code'));
    const status = await page.evaluate(() => window.presenter.startRemote('127.0.0.1'));
    const origin = new URL(status.url).origin;
    async function device(name, role) {
      const response = await fetch(`${origin}/remote/api/connect`, { method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, code: 'fictional-live-code' }) });
      assert.equal(response.status, 200);
      const cookie = response.headers.get('set-cookie').split(';')[0];
      const pending = await page.evaluate(() => window.presenter.getRemoteStatus());
      await page.evaluate(({ id, role }) => window.presenter.approveRemoteRequest(id, role),
        { id: pending.pending.find((entry) => entry.name === name).id, role });
      return cookie;
    }
    const view = await device('Fictional viewer', 'view');
    const control = await device('Fictional controller', 'control');
    const bible = await (await fetch(`${origin}/remote/api/bible`, { headers: { Cookie: control } })).json();
    const command = { kind: 'bible', book: 1, chapter: 2, verse: 1, primaryId: bible.primaryId, secondaryId: bible.secondaryId };
    const send = (cookie, payload, requestOrigin = origin) => fetch(`${origin}/remote/api/present`, { method: 'POST',
      headers: { Origin: requestOrigin, Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    assert.equal((await send(view, command)).status, 403);
    assert.equal((await send(control, command, 'http://example.invalid')).status, 403);
    assert.equal((await send(control, command)).status, 409);
    const output = await openOutput(app, page);
    await openOutputSettings(page);
    await page.getByLabel('Verse text').selectOption('secondary');
    await page.getByLabel('Output font').selectOption('baloo-classic');
    await page.getByRole('button', { name: 'Close output settings', exact: true }).click();
    const verse = (await page.evaluate(() => window.presenter.getBibleVerses(1, 2))).find((entry) => entry.number === 1);
    const result = await send(control, command);
    assert.equal(result.status, 200);
    assert.equal((await result.json()).result, 'confirmed');
    await output.waitForFunction((text) => document.querySelector('.projection-text')?.textContent === text, verse.secondary.trim());
    assert.equal(await output.locator('.projection-content').getAttribute('data-font'), 'baloo-classic');
    await page.getByRole('button', { name: 'Chapter 2', pressed: true }).waitFor();
    await page.getByRole('button', { name: 'Select verse 1', pressed: true }).waitFor();
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).bible.text, verse.secondary.trim());
    const songCommand = { kind: 'song', id: song.id, generation: 1, index: 1 };
    assert.equal((await send(control, { ...songCommand, generation: 0 })).status, 409);
    const songResult = await send(control, songCommand);
    assert.equal(songResult.status, 200);
    assert.equal((await songResult.json()).result, 'confirmed');
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Fictional chorus');
    assert.equal(await output.locator('.projection-content').getAttribute('data-font'), 'baloo-classic');
    await navigate(page, 'Songs');
    await page.locator('.song-preview .song-tile.chosen').getByText('Fictional chorus').waitFor();
    const phoneWindow = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, url) => {
      const window = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
      void window.loadURL(url);
    }, status.url);
    const phone = await phoneWindow;
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.getByLabel('Device name').fill('Fictional control browser');
    await phone.getByLabel('Remote code').fill('fictional-live-code');
    await phone.getByRole('button', { name: 'Request access' }).click();
    await page.waitForFunction(async () => (await window.presenter.getRemoteStatus()).pending.some((entry) => entry.name === 'Fictional control browser'));
    const request = (await page.evaluate(() => window.presenter.getRemoteStatus())).pending.find((entry) => entry.name === 'Fictional control browser');
    await page.evaluate((id) => window.presenter.approveRemoteRequest(id, 'control'), request.id);
    await phone.getByText('Approved for control').waitFor();
    await phone.locator('#books button').first().click();
    await phone.locator('#chapters button').first().click();
    await phone.locator('#verses button').nth(1).click();
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).song.slides[1].text, 'Fictional chorus');
    await phone.locator('#preview').click();
    await phone.getByText('Output renderer confirmed the slide. Check OBS or the projector.').waitFor();
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).bible.location.verse, 2);
    await phone.locator('#preview.is-live').waitFor();
    assert.equal(await phone.locator('#preview-label').textContent(), 'LIVE · TAP TO GO LIVE');
    await phone.getByRole('button', { name: 'Recent', exact: true }).click();
    const recent = await page.evaluate(() => window.presenter.getRecentBibleReferences());
    await phone.getByRole('button', { name: recent.find((entry) => entry.chapter === 2).reference }).click();
    await page.waitForFunction(async () => (await window.presenter.getProjection()).bible?.location?.chapter === 2);
    await phone.getByRole('button', { name: 'Songs', exact: true }).click();
    await phone.getByRole('button', { name: 'Schedule', exact: true }).click();
    await phone.getByRole('button', { name: 'Fictional Live song' }).click();
    await phone.getByRole('button', { name: /Fictional chorus/ }).click();
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Fictional chorus');
    await phone.locator('#slides .slide.is-live').getByText('Fictional chorus').waitFor();
    await phone.getByRole('button', { name: 'Schedule', exact: true }).click();
    await phone.locator('#schedule button.is-live').getByText('Fictional Live song').waitFor();
    const devices = await page.evaluate(() => window.presenter.getRemoteStatus());
    await page.evaluate((id) => window.presenter.revokeRemoteDevice(id), devices.devices.find((entry) => entry.name === 'Fictional controller').id);
    assert.equal((await send(control, songCommand)).status, 403);
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).song.slides[1].text, 'Fictional chorus');
    await page.evaluate(() => window.presenter.stopRemote());
    await phone.getByText('DISCONNECTED').waitFor();
    await page.evaluate(() => window.presenter.startRemote('127.0.0.1'));
    await phone.getByText('Approved for control').waitFor();
    await phone.getByRole('button', { name: 'Schedule', exact: true }).click();
    await phone.getByRole('button', { name: 'Fictional Live song' }).waitFor();
    assert.equal(await phone.locator('#slides button').count(), 0);
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).song.slides[1].text, 'Fictional chorus');
    await page.evaluate(() => window.presenter.stopRemote());
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('remote rejects overlapping actions, changed settings and revoked controllers', { timeout: 90000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-remote-races-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await navigate(page, 'Bible');
    await page.evaluate(() => window.presenter.saveRemoteCode('fictional-race-code'));
    const status = await page.evaluate(() => window.presenter.startRemote('127.0.0.1'));
    const origin = new URL(status.url).origin;
    async function device(name) {
      const response = await fetch(`${origin}/remote/api/connect`, { method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, code: 'fictional-race-code' }) });
      assert.equal(response.status, 200);
      const cookie = response.headers.get('set-cookie').split(';')[0];
      const pending = await page.evaluate(() => window.presenter.getRemoteStatus());
      await page.evaluate((id) => window.presenter.approveRemoteRequest(id, 'control'),
        pending.pending.find((entry) => entry.name === name).id);
      const devices = await page.evaluate(() => window.presenter.getRemoteStatus());
      return { cookie, id: devices.devices.find((entry) => entry.name === name).id };
    }
    const firstDevice = await device('Race controller one');
    const secondDevice = await device('Race controller two');
    const bible = await (await fetch(`${origin}/remote/api/bible`, { headers: { Cookie: firstDevice.cookie } })).json();
    const command = { kind: 'bible', book: 1, chapter: 1, verse: 1, primaryId: bible.primaryId, secondaryId: bible.secondaryId };
    const send = (device) => fetch(`${origin}/remote/api/present`, { method: 'POST',
      headers: { Origin: origin, Cookie: device.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(command) });
    await openOutput(app, page);
    await app.evaluate(({ ipcMain }) => {
      const original = ipcMain.listeners('remote:settings-reply')[0];
      ipcMain.removeListener('remote:settings-reply', original);
      globalThis.fixtureRemoteReplies = 0;
      ipcMain.on('remote:settings-reply', (...args) => {
        globalThis.fixtureRemoteReplies++;
        // Long enough to change settings on the laptop, inside the app's 3 second reply limit.
        setTimeout(() => original(...args), 2000);
      });
    });
    async function replyCount() { return app.evaluate(() => globalThis.fixtureRemoteReplies); }
    async function waitForReply(previous) {
      for (let i = 0; i < 100; i++) {
        if (await replyCount() > previous) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error('Remote settings request did not reach the controller.');
    }
    let before = await replyCount();
    let pending = send(firstDevice);
    await waitForReply(before);
    await openOutputSettings(page);
    await page.getByLabel('Verse text').selectOption('primary');
    await page.getByRole('button', { name: 'Close output settings', exact: true }).click();
    assert.equal((await pending).status, 409);
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).status, 'blank');

    before = await replyCount();
    pending = send(firstDevice);
    await waitForReply(before);
    assert.equal((await send(secondDevice)).status, 409);
    const accepted = await pending;
    assert.equal(accepted.status, 200);
    const previousVersion = (await page.evaluate(() => window.presenter.getProjection())).version;

    before = await replyCount();
    pending = send(firstDevice);
    await waitForReply(before);
    await page.evaluate((id) => window.presenter.revokeRemoteDevice(id), firstDevice.id);
    assert.equal((await pending).status, 409);
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).version, previousVersion);
    assert.equal((await send(firstDevice)).status, 403);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('screen-free Live reaches Remote and OBS without showing a projector window', { timeout: 90000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-screen-free-'));
  const song = { id: 'song', origin: 'local', website: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
    local: { title: 'Screen-free fixture', titleTamil: null, author: null, copyright: null,
      slides: [{ kind: 'Verse', label: 'Verse', text: 'Screen-free lyrics' }] } };
  let app;
  try {
    await fs.mkdir(path.join(userData, 'songs'), { recursive: true });
    await fs.writeFile(path.join(userData, 'songs', 'library.json'), JSON.stringify({ version: 1, generation: 1, songs: [song], schedule: ['song'] }));
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await navigate(page, 'Bible');
    await page.evaluate(() => window.presenter.saveRemoteCode('screen-free-test-code'));
    const service = await page.evaluate(() => window.presenter.startRemote('127.0.0.1'));
    const origin = new URL(service.url).origin;
    const response = await fetch(`${origin}/remote/api/connect`, { method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Screen-free controller', code: 'screen-free-test-code' }) });
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const pending = await page.evaluate(() => window.presenter.getRemoteStatus());
    await page.evaluate((id) => window.presenter.approveRemoteRequest(id, 'control'), pending.pending[0].id);
    await page.getByRole('button', { name: 'Start output', exact: true }).click();
    const modal = page.getByRole('dialog', { name: 'Start output' });
    await modal.getByRole('radio', { name: /OBS & Remote only/ }).check();
    const outputWindow = app.waitForEvent('window').catch(() => null);
    await modal.getByRole('button', { name: 'Start output', exact: true }).click();
    const output = await outputWindow;
    assert.ok(output, 'Screen-free renderer did not open');
    await output.locator('.projection-screen').waitFor({ state: 'attached' });
    await page.getByText('OBS only', { exact: true }).waitFor();
    await page.setViewportSize({ width: 760, height: 560 });
    await openControls(page);
    for (const name of ['Add projector', 'Show output', 'Stop output', 'Output settings']) {
      const bounds = await page.getByRole('button', { name, exact: true }).boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 760, `${name} must remain visible on a narrow laptop`);
    }
    assert.deepEqual(await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().includes('view=output'));
      return { visible: window.isVisible(), muted: window.webContents.isAudioMuted() };
    }), { visible: false, muted: true });
    const sourceWindow = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, url) => {
      const window = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
      void window.loadURL(url);
    }, `${origin}/a`);
    const source = await sourceWindow;
    const send = (payload) => fetch(`${origin}/remote/api/present`, { method: 'POST',
      headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const result = await send({ kind: 'song', id: song.id, generation: 1, index: 0 });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).result, 'confirmed');
    await source.waitForFunction(() => document.getElementById('primary')?.textContent === 'Screen-free lyrics');
    await source.locator('#output').waitFor({ state: 'visible' });
    await page.evaluate(() => window.presenter.setMirrorEnabled(true));
    const mirror = await fetch(`${origin}/mirror/frame`);
    assert.equal(mirror.status, 204);
    assert.equal(mirror.headers.get('x-presenter-mirror'), 'no-projector');
    const bible = await (await fetch(`${origin}/remote/api/bible`, { headers: { Cookie: cookie } })).json();
    const verse = await send({ kind: 'bible', book: 1, chapter: 1, verse: 1, primaryId: bible.primaryId, secondaryId: bible.secondaryId });
    assert.equal(verse.status, 200);
    assert.equal((await verse.json()).result, 'confirmed');
    await page.waitForFunction(async () => (await window.presenter.getRecentBibleReferences()).length > 0);
    await openControls(page);
    await page.getByRole('button', { name: 'Add projector' }).click();
    const add = page.getByRole('dialog', { name: 'Add projector' });
    await add.locator('input[name="start-output-screen"]').first().check();
    page.once('dialog', (dialog) => dialog.dismiss());
    await add.getByRole('button', { name: 'Add projector', exact: true }).click();
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).displayId, null);
    await add.getByRole('button', { name: 'Cancel' }).click();
    const prior = await page.evaluate(() => window.presenter.getProjection());
    const display = (await page.evaluate(() => window.presenter.getDisplays()))[0];
    await page.evaluate(() => window.presenter.showProjection('Changed during confirmation'));
    await assert.rejects(page.evaluate(({ id, version }) => window.presenter.attachProjection(id, version),
      { id: display.id, version: prior.version }), /Live output changed/);
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).displayId, null);
    await page.evaluate(() => window.presenter.blankProjection());
    await source.locator('#output').waitFor({ state: 'hidden' });
    await page.evaluate(() => window.presenter.stopProjection());
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).status, 'stopped');
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('a Live announcement fills Lower third C only and returns after Blank with Show output', { timeout: 90000 }, async (t) => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-announcement-output-'));
  const ts = require('typescript');
  const Module = require('node:module');
  const filename = path.join(__dirname, '..', 'src', 'announcementSlides.ts');
  const slideModule = new Module(filename, module);
  slideModule.filename = filename;
  slideModule.paths = module.paths;
  slideModule._compile(ts.transpileModule(require('node:fs').readFileSync(filename, 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
  const { defaultAnnouncementDesign } = require('../dist-electron/shared/announcements.js');
  const post = { id: 'post', revision: 'r1', kind: 'text', category: 'ANNOUNCEMENT', title: { en: 'Fictional notice', ta: null },
    body: { en: { v: 1, blocks: [{ t: 'p', spans: [{ text: 'Fictional announcement body' }] }] },
      ta: { v: 1, blocks: [{ t: 'p', spans: [{ text: 'தமிழ் அறிவிப்பு English 123' }] }] } },
    visibility: { showFrom: '2027-01-01', showThrough: '2027-01-05', expiresAt: '2027-01-05T18:30:00.000Z' } };
  const snapshot = { format: 'bethel-presenter-announcements', version: 2, sourceId: 'site', snapshotId: 'one',
    generatedAt: '2026-12-28T08:30:00.000Z', branchId: 'branch', branchName: 'Fictional branch',
    timezone: 'Asia/Kolkata', asOfDate: '2026-12-28', complete: true, itemCount: 1, announcements: [post], assets: [] };
  const design = { ...defaultAnnouncementDesign, language: 'en' };
  const live = { sourceId: 'site', branchId: 'branch', branchName: 'Fictional branch', postId: 'post', revision: 'r1',
    title: 'Fictional notice', slides: slideModule.exports.buildAnnouncementSlides(post, snapshot, design, [], () => true), index: 0, design };
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    if (!await app.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable())) { t.skip('Windows secure storage unavailable'); return; }
    await app.evaluate((_electron, body) => {
      globalThis.fetch = async () => new Response(body, { headers: { 'content-type': 'application/json' } });
    }, JSON.stringify(snapshot));
    await page.evaluate((key) => window.presenter.configureWebsiteSync('https://example.invalid', key), `bph1.${'a'.repeat(22)}.${'b'.repeat(43)}`);
    await page.evaluate(async () => window.presenter.applyAnnouncements((await window.presenter.stageAnnouncements()).token, false));
    await navigate(page, 'Bethel Announcements');
    await page.locator('.ann-post').filter({ hasText: 'Fictional notice' }).click();
    await page.getByText('No website title was supplied in this language.', { exact: false }).waitFor();
    assert.doesNotMatch(await page.locator('.ann-controls select').first().locator('option[value="ta"]').textContent(), /unavailable/);
    await page.locator('.ann-preview-frame').getByText('தமிழ் அறிவிப்பு English 123', { exact: true }).waitFor();
    await page.evaluate(() => window.presenter.saveRemoteCode('announcement-test-code'));
    const origin = new URL((await page.evaluate(() => window.presenter.startRemote('127.0.0.1'))).url).origin;
    const output = await openOutput(app, page);
    await page.evaluate((value) => window.presenter.showAnnouncementProjection(value, true), live);
    await output.getByText('Fictional announcement body').waitFor();

    const feed = async (slot) => (await fetch(`${origin}/obs/api?slot=${slot}`)).json();
    const lowerThirdC = await feed('C1');
    assert.equal(lowerThirdC.visible, true);
    assert.equal(lowerThirdC.announcement.branchName, 'Fictional branch');
    for (const slot of ['A1', 'B1', 'D1']) {
      const other = await feed(slot);
      assert.equal(other.visible, false, `${slot} stays clear`);
      assert.equal(other.announcement, null);
    }
    const sourceWindow = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, url) => {
      const window = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
      void window.loadURL(url);
    }, `${origin}/c`);
    const source = await sourceWindow;
    await source.locator('#announcement .announcement-sheet').getByText('Fictional announcement body').waitFor();

    const tamilDesign = { ...design, language: 'ta' };
    const tamilLive = { ...live, title: slideModule.exports.announcementTitle(post, 'ta'), design: tamilDesign,
      slides: slideModule.exports.buildAnnouncementSlides(post, snapshot, tamilDesign, [], () => true) };
    await page.evaluate((value) => window.presenter.showAnnouncementProjection(value, true), tamilLive);
    const tamilText = 'தமிழ் அறிவிப்பு English 123';
    await output.getByText(tamilText, { exact: true }).waitFor();
    await source.locator('#announcement .announcement-sheet').getByText(tamilText, { exact: true }).waitFor();
    const fontInfo = (view) => view.getByText(tamilText, { exact: true }).evaluate(async (element) => ({
      family: getComputedStyle(element).fontFamily,
      tamil: (await document.fonts.load('400 50px "Announcement Tamil"', 'தமிழ்')).map((face) => face.status),
      english: (await document.fonts.load('400 50px "Announcement Inter"', 'English')).map((face) => face.status),
    }));
    const projectorFont = await fontInfo(output);
    assert.match(projectorFont.family, /Announcement Tamil.*Announcement Inter/);
    assert.deepEqual(projectorFont.tamil, ['loaded']);
    assert.deepEqual(projectorFont.english, ['loaded']);
    assert.deepEqual(await fontInfo(source), projectorFont);

    await page.getByRole('button', { name: 'Blank output', exact: true }).click();
    await source.locator('#announcement').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Show output', exact: true }).click();
    await output.getByText(tamilText, { exact: true }).waitFor();
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).status, 'live');
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('screen-free startup errors are visible without a display', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-screen-free-failure-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('projection:start');
      ipcMain.handle('projection:start', () => { throw new Error('Simulated output startup failure'); });
    });
    await page.getByRole('button', { name: 'Start output', exact: true }).click();
    const modal = page.getByRole('dialog', { name: 'Start output' });
    await modal.getByRole('radio', { name: /OBS & Remote only/ }).check();
    await modal.getByRole('button', { name: 'Start output', exact: true }).click();
    await modal.getByRole('alert').waitFor();
    assert.match(await modal.getByRole('alert').textContent(), /Simulated output startup failure/);
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).status, 'stopped');
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('Lower third C shows Live service shortcut media only when turned on', { timeout: 90000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-obs-media-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await page.evaluate(() => window.presenter.saveRemoteCode('fictional-obs-code'));
    const origin = new URL((await page.evaluate(() => window.presenter.startRemote('127.0.0.1'))).url).origin;
    const feed = async (slot) => (await fetch(`${origin}/obs/api?slot=${slot}`)).json();
    const intro = (await page.evaluate(() => window.presenter.getMediaLibrary())).assignments.intro;
    await page.evaluate(() => window.presenter.startProjection(null));
    await page.evaluate((id) => window.presenter.showMedia(id), intro);
    assert.equal((await feed('C1')).visible, false, 'Off by default');
    assert.equal((await fetch(`${origin}/obs/media/${intro}`)).status, 404);

    const turn = (on) => page.evaluate(async (value) => {
      const settings = await window.presenter.getObsSettings();
      return window.presenter.saveObsSettings('C1', { ...settings.outputs.C1, serviceMedia: value }, settings.revision);
    }, on);
    assert.equal((await turn(true)).outputs.C1.serviceMedia, true);
    const shown = await feed('C1');
    assert.equal(shown.media.id, intro);
    assert.equal((await feed('A1')).visible, false);
    const part = await fetch(`${origin}/obs/media/${intro}`, { headers: { range: 'bytes=0-9' } });
    assert.equal(part.status, 206);
    assert.equal((await part.arrayBuffer()).byteLength, 10);

    const sourceWindow = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, url) => {
      const window = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
      void window.loadURL(url);
    }, `${origin}/c`);
    const source = await sourceWindow;
    const element = shown.media.type === 'video' ? 'video' : 'img';
    await source.waitForFunction((tag) => {
      const item = document.querySelector(`#media ${tag}`);
      return item && (tag === 'video' ? item.muted && item.readyState >= 2 : item.naturalWidth > 0);
    }, element);
    await page.evaluate(() => window.presenter.blankProjection());
    await source.locator('#media').waitFor({ state: 'hidden' });
    assert.equal(await source.locator('#media > *').count(), 0);
    assert.equal((await fetch(`${origin}/obs/media/${intro}`)).status, 404);
    assert.equal((await turn(false)).outputs.C1.serviceMedia, undefined);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('OBS outputs persist settings and render independent Bible languages safely', { timeout: 120000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-obs-output-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    let page = await app.firstWindow();
    await page.evaluate(() => window.presenter.saveRemoteCode('fictional-obs-code'));
    const status = await page.evaluate(() => window.presenter.startRemote('127.0.0.1'));
    const origin = new URL(status.url).origin;
    for (const route of ['a', 'a1', 'a2', 'b', 'b2', 'c', 'd', 'e', 'g']) {
      assert.equal((await fetch(`${origin}/${route}`)).status, 200);
    }
    await navigate(page, 'Settings');
    await page.getByRole('tab', { name: 'Remote' }).click();
    await page.getByLabel('Bible verse languages').selectOption('secondary');
    await page.getByRole('button', { name: 'Apply draft' }).click();
    await page.getByText('OBS output settings applied.').waitFor();
    assert.equal((await page.evaluate(() => window.presenter.getObsSettings())).outputs.A1.bibleLanguage, 'secondary');
    await page.getByRole('button', { name: 'Restore defaults' }).click();
    assert.equal(await page.getByLabel('Bible verse languages').inputValue(), 'both');
    assert.equal((await page.evaluate(() => window.presenter.getObsSettings())).outputs.A1.bibleLanguage, 'secondary');
    await page.getByRole('button', { name: 'Discard draft' }).click();
    assert.equal(await page.getByLabel('Bible verse languages').inputValue(), 'secondary');

    await navigate(page, 'Bible');
    const output = await openOutput(app, page);
    await openOutputSettings(page);
    await page.getByLabel('Verse text').selectOption('primary');
    await page.getByRole('button', { name: 'Close output settings', exact: true }).click();
    const verse = (await page.evaluate(() => window.presenter.getBibleVerses(1, 1))).find((entry) => entry.number === 1);
    await page.getByRole('button', { name: 'Select verse 1', exact: true }).click();
    await output.waitForFunction((text) => document.querySelector('.projection-text')?.textContent === text, verse.primary.trim());
    const sourceWindow = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, url) => {
      const window = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
      void window.loadURL(url);
    }, `${origin}/a`);
    const source = await sourceWindow;
    await source.setViewportSize({ width: 1920, height: 1080 });
    await source.waitForFunction((text) => document.getElementById('secondary')?.textContent === text, verse.secondary);
    assert.equal(await source.locator('#primary').textContent(), '');
    assert.equal(await source.locator('#output').isVisible(), true);
    const b2 = (await page.evaluate(() => window.presenter.getObsSettings())).outputs.B2;
    let fixture = { revision: 1, config: b2, visible: true, reference: 'யோவான் 3:16', primary: 'Fictional primary', secondary: null };
    await source.route('**/obs/api?*', (route) => route.fulfill({ json: fixture }));
    await source.waitForFunction(() => document.getElementById('reference')?.textContent === 'யோவான் 3:16');
    let layout = await source.evaluate(() => {
      const box = document.querySelector('#lines').getBoundingClientRect(), text = document.querySelector('#primary').getBoundingClientRect();
      return { delta: Math.abs((box.top + box.height / 2) - (text.top + text.height / 2)), size: getComputedStyle(document.querySelector('#reference')).fontSize };
    });
    assert.ok(layout.delta < 1);
    const baseReferenceSize = layout.size;
    const bibles = await page.evaluate(() => window.presenter.getBibleLibrary());
    const tamil = bibles.editions.find((entry) => entry.id === 'bundled-tamil');
    const english = bibles.editions.find((entry) => entry.id === 'bundled-english');
    const references = tamil.books.map((name, index) => `${name} 150:176 / ${english.books[index]} 150:176`);
    assert.equal(references.length, 66);
    const overflowingBooks = await source.evaluate(async (references) => {
      await document.fonts.ready;
      const text = document.getElementById('text'), reference = document.getElementById('reference');
      const oldText = reference.textContent, oldFont = text.style.fontFamily, oldSize = reference.style.fontSize;
      const overflowing = [];
      reference.style.fontSize = '1.1cqw';
      for (const font of ['Baloo', 'Tamil', 'Inter']) {
        text.style.fontFamily = font;
        for (const value of references) {
          reference.textContent = value;
          if (reference.scrollWidth > reference.clientWidth + 1) overflowing.push(`${font}: ${value}`);
        }
      }
      reference.textContent = oldText; reference.style.fontSize = oldSize; text.style.fontFamily = oldFont;
      return overflowing;
    }, references);
    assert.deepEqual(overflowingBooks, []);
    fixture = { ...fixture, primary: 'A longer fictional primary verse with extra words.', secondary: 'A second fictional language.' };
    await source.waitForFunction(() => document.getElementById('secondary')?.textContent === 'A second fictional language.');
    layout = await source.evaluate(() => {
      const first = document.querySelector('#primary').getBoundingClientRect(), second = document.querySelector('#secondary').getBoundingClientRect();
      return { firstTop: first.top, firstBottom: first.bottom, secondTop: second.top, size: getComputedStyle(document.querySelector('#reference')).fontSize };
    });
    assert.ok(layout.firstBottom < layout.secondTop);
    assert.equal(layout.size, baseReferenceSize);
    fixture = { ...fixture, reference: 'வெளிப்படுத்தின விசேஷம் 22:21 / Revelation 22:21 with an unusually long imported name' };
    await source.waitForFunction(() => document.title.includes('reference reduced'));
    assert.ok(parseFloat(await source.locator('#reference').evaluate((element) => getComputedStyle(element).fontSize)) < parseFloat(baseReferenceSize));
    await source.unroute('**/obs/api?*');
    await page.evaluate(() => window.presenter.showSongProjection({ title: 'Fictional OBS song', index: 0,
      slides: [{ label: 'Verse', text: 'First fictional line\nSecond fictional line' }], appearance: { font: 'baloo', shadow: false } }));
    await source.waitForFunction(() => document.getElementById('primary')?.textContent === 'First fictional line\nSecond fictional line');
    await source.route('**/obs/api?*', (route) => route.abort());
    await source.waitForFunction(() => document.title.includes('connection or data error'));
    await source.locator('#output').waitFor({ state: 'hidden' });
    await source.unroute('**/obs/api?*');
    await source.locator('#output').waitFor({ state: 'visible' });
    await page.evaluate(() => window.presenter.blankProjection());
    await source.locator('#output').waitFor({ state: 'hidden' });
    await app.close();
    app = await electron.launch(options(userData));
    page = await app.firstWindow();
    assert.equal((await page.evaluate(() => window.presenter.getObsSettings())).outputs.A1.bibleLanguage, 'secondary');
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('OBS presets migrate old settings, preserve song snapshots and warn for very long text', { timeout: 120000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-obs-presets-'));
  const legacy = { graphic: 'a1', graphicName: 'a1.png', align: 'center', color: '#ffffff', bibleLanguage: 'both',
    reference: true, layout: 'stacked', font: 'baloo', x: 11, y: 70, width: 78, size: 2.4, opacity: 100 };
  const outputs = Object.fromEntries(['A1', 'A2', 'B1', 'B2', 'C1', 'D1', 'E1', 'G1'].map((slot) => [slot, { ...legacy }]));
  const settingsFile = path.join(userData, 'obs', 'settings.json');
  await fs.mkdir(path.dirname(settingsFile), { recursive: true });
  await fs.writeFile(settingsFile, JSON.stringify({ version: 1, revision: 9, outputs }));
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    const migrated = await page.evaluate(() => window.presenter.getObsSettings());
    assert.equal(migrated.version, 2);
    assert.equal(migrated.outputs.A1.height, 30);
    assert.equal(migrated.outputs.A1.surface, 'none');
    assert.equal(migrated.outputs.A1.songLabel, false);
    assert.equal(migrated.outputs.A1.logo, false);
    assert.equal(JSON.parse(await fs.readFile(settingsFile, 'utf8')).version, 1, 'Loading must not overwrite old settings');
    await page.evaluate(() => window.presenter.saveRemoteCode('fictional-preset-code'));
    const status = await page.evaluate(() => window.presenter.startRemote('127.0.0.1'));
    const origin = new URL(status.url).origin;
    await navigate(page, 'Settings');
    await page.getByRole('tab', { name: 'Remote' }).click();
    await page.getByRole('button', { name: 'Bilingual lower bar' }).click();
    assert.equal((await page.evaluate(() => window.presenter.getObsSettings())).outputs.A1.surface, 'none');
    await page.getByLabel('Show song section label', { exact: true }).check();
    await page.getByRole('button', { name: 'Apply draft' }).click();
    await page.getByText('OBS output settings applied.').waitFor();
    const saved = await page.evaluate(() => window.presenter.getObsSettings());
    assert.deepEqual({ surface: saved.outputs.A1.surface, height: saved.outputs.A1.height, layout: saved.outputs.A1.layout,
      font: saved.outputs.A1.font, secondaryFont: saved.outputs.A1.secondaryFont, songLabel: saved.outputs.A1.songLabel, logo: saved.outputs.A1.logo },
    { surface: 'lower-bar', height: 19, layout: 'side-by-side', font: 'baloo-classic', secondaryFont: 'inter', songLabel: true, logo: true });
    assert.equal(JSON.parse(await fs.readFile(settingsFile, 'utf8')).version, 2);
    assert.equal((await fetch(`${origin}/remote/baloo-classic.ttf`)).status, 200);

    const output = await openOutput(app, page);
    const sourceWindow = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, url) => {
      const window = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
      void window.loadURL(url);
    }, `${origin}/a1`);
    const source = await sourceWindow;
    await source.setViewportSize({ width: 1920, height: 1080 });
    const song = { title: 'Snapshot example', slides: [{ label: 'Verse 1', text: 'First fictional song slide' },
      { label: 'Chorus', text: 'Second fictional song slide' }], index: 0,
    appearance: { font: 'baloo-classic', shadow: false, showSongLabel: false } };
    await page.evaluate((value) => window.presenter.showSongProjection(value), song);
    await source.waitForFunction(() => document.getElementById('reference')?.textContent === 'Verse 1');
    assert.equal(await source.locator('#text').evaluate((element) => getComputedStyle(element).fontFamily), 'Classic');
    assert.ok(await source.evaluate(async () => (await document.fonts.load('16px Classic')).length > 0));
    assert.match(await output.locator('.projection-content').evaluate((element) => getComputedStyle(element).fontFamily), /Baloo Thambi Classic/);
    assert.ok(await output.evaluate(async () => (await document.fonts.load('16px "Baloo Thambi Classic"')).length > 0));
    assert.equal(await source.locator('#logo').isVisible(), true);
    assert.ok(await source.locator('#logo').evaluate((image) => image.naturalWidth > 0));
    assert.equal(await output.locator('.projection-reference').count(), 0, 'OBS and projector label options are independent');
    await page.evaluate((value) => window.presenter.showSongProjection(value), { ...song, appearance: { ...song.appearance, showSongLabel: true } });
    await output.waitForFunction(() => document.querySelector('.projection-reference')?.textContent === 'Verse 1');
    await page.evaluate(() => window.presenter.showLiveSongSlide(1));
    await output.waitForFunction(() => document.querySelector('.projection-reference')?.textContent === 'Chorus');
    await source.waitForFunction(() => document.getElementById('reference')?.textContent === 'Chorus');
    assert.equal(await output.locator('.projection-text').textContent(), 'Second fictional song slide');

    const longText = 'Fictional long verse text '.repeat(60).trim();
    await page.evaluate((text) => window.presenter.showBibleProjection({ text: `${text}\n\n${text}`, reference: 'Sample 1:1',
      primaryId: 'primary', secondaryId: 'secondary', verseRole: 'both', appearance: { font: 'baloo-classic', shadow: false },
      translations: { primary: { text, reference: 'Sample A 1:1' }, secondary: { text, reference: 'Sample B 1:1' } } }), longText);
    await source.waitForFunction(() => document.title.includes('text very small'));
    const layout = await source.evaluate(() => ({
      visible: !document.getElementById('output').hidden,
      surface: document.getElementById('text').className,
      lines: document.getElementById('lines').className,
      fits: ['primary', 'secondary'].every((name) => {
        const element = document.getElementById(name), parent = element.parentElement;
        return element.scrollHeight <= parent.clientHeight && element.scrollWidth <= parent.clientWidth;
      }),
      secondaryFont: getComputedStyle(document.getElementById('secondary')).fontFamily,
    }));
    assert.equal(layout.visible, true);
    assert.equal(layout.surface, 'surface-lower-bar');
    assert.match(layout.lines, /side-by-side/);
    assert.equal(layout.fits, true);
    assert.equal(layout.secondaryFont, 'Inter');
    await page.waitForFunction(async () => await window.presenter.getObsRenderStatus('A1') === 'small');
    for (const [button, surface, sideBySide, height] of [
      ['Right-side panel', 'surface-right-panel', false, 100],
      ['Centred lower bar', 'surface-lower-bar', false, 19],
    ]) {
      await page.getByRole('button', { name: button }).click();
      await page.getByRole('button', { name: 'Apply draft' }).click();
      await source.waitForFunction(({ surface, sideBySide, height }) =>
        document.getElementById('text').className === surface &&
        document.getElementById('text').style.height === `${height}%` &&
        document.getElementById('lines').classList.contains('side-by-side') === sideBySide,
      { surface, sideBySide, height });
      await source.waitForFunction(() => document.title.includes('text very small'));
      assert.equal(await source.locator('#output').isVisible(), true);
    }
    await source.route('**/remote/logo.png', (route) => route.abort());
    await source.reload();
    await source.waitForFunction(() => document.title.includes('logo unavailable'));
    await source.locator('#output').waitFor({ state: 'hidden' });
    await page.waitForFunction(async () => await window.presenter.getObsRenderStatus('A1') === 'error');
    await source.unroute('**/remote/logo.png');
    await source.locator('#output').waitFor({ state: 'visible' });
    assert.ok(await source.locator('#logo').evaluate((image) => image.naturalWidth > 0));
    await page.evaluate(() => window.presenter.blankProjection());
    await source.locator('#output').waitFor({ state: 'hidden' });
    await page.waitForFunction(async () => await window.presenter.getObsRenderStatus('A1') === 'inactive');
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('Projector Mirror captures output, clears on blank and freezes on disconnect', { timeout: 120000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-mirror-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await page.evaluate(() => window.presenter.saveRemoteCode('fictional-mirror-code'));
    const status = await page.evaluate(() => window.presenter.startRemote('127.0.0.1'));
    const origin = new URL(status.url).origin;
    assert.equal((await fetch(`${origin}/mirror/frame`)).status, 204);
    const output = await openOutput(app, page);
    assert.equal((await fetch(`${origin}/mirror/frame`)).status, 204);
    await page.evaluate(() => window.presenter.showProjection('Fictional mirror picture'));
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Fictional mirror picture');
    assert.equal(status.mirrorEnabled, false, 'Mirror must be off until it is turned on');
    let response = await fetch(`${origin}/mirror/frame`);
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('x-presenter-mirror'), 'disabled');
    assert.equal((await page.evaluate(() => window.presenter.setMirrorEnabled(true))).mirrorEnabled, true);
    response = await fetch(`${origin}/mirror/frame`);
    assert.equal(response.status, 200);
    const frame = Buffer.from(await response.arrayBuffer());
    const same = await app.evaluate(async ({ BrowserWindow, nativeImage }, encoded) => {
      const window = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().includes('view=output'));
      const captured = await window.webContents.capturePage();
      const received = nativeImage.createFromBuffer(Buffer.from(encoded, 'base64'));
      return !captured.isEmpty() && captured.getSize().width === received.getSize().width &&
        captured.getSize().height === received.getSize().height && captured.toBitmap().equals(received.toBitmap());
    }, frame.toString('base64'));
    assert.equal(same, true);
    const mirrorWindow = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, url) => {
      const window = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
      void window.loadURL(url);
    }, `${origin}/mirror`);
    const mirror = await mirrorWindow;
    await mirror.locator('#frame').waitFor({ state: 'visible' });
    await mirror.waitForFunction(() => document.getElementById('frame').naturalWidth > 0);
    const frameSize = await mirror.locator('#frame').evaluate((image) => ({ width: image.naturalWidth, height: image.naturalHeight }));
    await mirror.setViewportSize({ width: 600, height: Math.round(600 * frameSize.height / frameSize.width) + 200 });
    const picture = await mirror.screenshot({ omitBackground: true });
    const alpha = await app.evaluate(({ nativeImage }, encoded) => {
      const image = nativeImage.createFromBuffer(Buffer.from(encoded, 'base64'));
      const { width, height } = image.getSize(), pixels = image.toBitmap();
      return { top: pixels[(Math.floor(width / 2) * 4) + 3],
        middle: pixels[(Math.floor(height / 2) * width + Math.floor(width / 2)) * 4 + 3] };
    }, picture.toString('base64'));
    assert.equal(alpha.top, 0, 'Non-matching aspect ratios must leave a transparent margin');
    assert.equal(alpha.middle, 255, 'The captured projector picture must remain visible');
    const monitorWindow = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, url) => {
      const window = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
      void window.loadURL(url);
    }, `${origin}/mirror-monitor`);
    const monitor = await monitorWindow;
    await monitor.getByText('Connected · picture available').waitFor();
    await page.evaluate(() => window.presenter.setMirrorEnabled(false));
    await mirror.locator('#frame').waitFor({ state: 'hidden' });
    await mirror.waitForFunction(() => document.title.includes('turned off'));
    await monitor.getByText(/MIRROR IS OFF/).waitFor();
    await page.evaluate(() => window.presenter.setMirrorEnabled(true));
    await mirror.locator('#frame').waitFor({ state: 'visible' });
    await monitor.getByText('Connected · picture available').waitFor();
    await mirror.route('**/mirror/frame?client=*', (route) => route.abort());
    await monitor.getByText('CONNECTION LOST OR CAPTURE FAILED · the mirror may be frozen').waitFor();
    assert.equal(await mirror.locator('#frame').isVisible(), true);
    await mirror.unroute('**/mirror/frame?client=*');
    await monitor.getByText('Connected · picture available').waitFor();
    await page.evaluate(() => window.presenter.blankProjection());
    await mirror.locator('#frame').waitFor({ state: 'hidden' });
    assert.equal((await fetch(`${origin}/mirror/frame`)).status, 204);
    await page.evaluate(() => window.presenter.showProjection('Second fictional picture'));
    await mirror.locator('#frame').waitFor({ state: 'visible' });
    await page.evaluate(() => window.presenter.showMedia('default-intro'));
    await output.waitForFunction(() => {
      const video = document.querySelector('video');
      return video && video.readyState >= 2 && Number.isFinite(video.duration) && video.duration > 3;
    });
    const video = output.locator('video');
    await video.evaluate(async (element) => {
      element.pause();
      await new Promise((resolve) => { element.addEventListener('seeked', resolve, { once: true }); element.currentTime = element.duration / 4; });
    });
    await output.waitForTimeout(250);
    response = await fetch(`${origin}/mirror/frame`);
    assert.equal(response.status, 200);
    const firstVideoFrame = Buffer.from(await response.arrayBuffer());
    await video.evaluate(async (element) => {
      await new Promise((resolve) => { element.addEventListener('seeked', resolve, { once: true }); element.currentTime = element.duration * 3 / 4; });
    });
    let changed = false;
    for (let attempt = 0; attempt < 8 && !changed; attempt++) {
      await output.waitForTimeout(250);
      response = await fetch(`${origin}/mirror/frame`);
      assert.equal(response.status, 200);
      changed = !firstVideoFrame.equals(Buffer.from(await response.arrayBuffer()));
    }
    assert.equal(changed, true, 'Mirror did not capture the changed video frame');
    await app.evaluate(({ screen }) => screen.emit('display-removed', {}, screen.getAllDisplays()[0]));
    await page.getByText(/projector disconnected.*continue without a screen/i).waitFor();
    await mirror.locator('#frame').waitFor({ state: 'hidden' });
    await mirror.waitForFunction(() => document.title.includes('no projector'));
    await monitor.getByText(/NO PROJECTOR.*Mirror is unavailable/).waitFor();
    await page.evaluate(() => window.presenter.stopRemote());
    await monitor.getByText('CONNECTION LOST OR CAPTURE FAILED · the mirror may be frozen').waitFor();
    await mirror.waitForFunction(() => document.title.includes('connection lost'));
    assert.equal(await mirror.locator('#frame').isVisible(), false);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('Projector Mirror switch in Settings is off by default and remembered', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-mirror-switch-'));
  let app;
  const open = async () => {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await navigate(page, 'Settings');
    await page.getByRole('tab', { name: 'Remote', exact: true }).click();
    return { page, box: page.getByLabel('Enable Projector Mirror') };
  };
  try {
    let { page, box } = await open();
    await page.waitForFunction(async () => (await window.presenter.getRemoteStatus()).mirrorEnabled === false);
    assert.equal(await box.isChecked(), false);
    await box.click();
    await page.getByText('Projector Mirror turned on.').waitFor();
    assert.equal(await box.isChecked(), true);
    await assert.rejects(page.evaluate(() => window.presenter.setMirrorEnabled('yes')), /Invalid Projector Mirror setting/);
    await app.close(); app = null;
    ({ page, box } = await open());
    await page.waitForFunction(() => [...document.querySelectorAll('label')].some((label) =>
      label.textContent === 'Enable Projector Mirror' && label.querySelector('input').checked));
    await box.click();
    await page.getByText('Projector Mirror turned off.').waitFor();
    assert.equal(await box.isChecked(), false);
    await app.close(); app = null;
    await fs.writeFile(path.join(userData, 'mirror.json'), 'not json');
    ({ page, box } = await open());
    assert.equal((await page.evaluate(() => window.presenter.getRemoteStatus())).mirrorEnabled, false);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('song library sorts displayed titles without changing the saved schedule', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-song-sort-'));
  const local = (id, title) => ({
    id, origin: 'local', website: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
    local: { title, titleTamil: null, author: null, copyright: null,
      slides: [{ kind: 'Verse', label: 'Verse 1', text: 'Fictional words' }] },
  });
  const library = { version: 1, generation: 1, songs: [local('ten', '10 Example'), local('two', '2 Example'), local('alpha', 'Alpha')], schedule: ['ten', 'two'] };
  let app;
  try {
    await fs.mkdir(path.join(userData, 'songs'), { recursive: true });
    await fs.writeFile(path.join(userData, 'songs', 'library.json'), JSON.stringify(library));
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await navigate(page, 'Songs');
    const libraryButtons = page.locator('.song-library .song-row-button');
    await libraryButtons.first().waitFor();
    assert.deepEqual(await libraryButtons.allTextContents(), ['2 Example', '10 Example', 'Alpha']);
    const scheduleButtons = page.locator('.song-schedule .song-row-button');
    assert.deepEqual(await scheduleButtons.allTextContents(), ['0110 Example', '022 Example']);
    await page.getByRole('searchbox', { name: 'Search songs' }).fill('example');
    assert.deepEqual(await libraryButtons.allTextContents(), ['2 Example', '10 Example']);
    assert.deepEqual(await page.evaluate(() => window.presenter.getSongs()), library);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('schedule files save, overwrite and reopen in order without changing Live', { timeout: 90000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-saved-schedule-'));
  const files = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-schedule-files-'));
  const file = path.join(files, 'Sunday.bethel-schedule.json');
  const local = (id) => ({ id, origin: 'local', website: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
    local: { title: `Fictional ${id}`, titleTamil: null, author: null, copyright: null, slides: [{ kind: 'Verse', label: 'Verse', text: 'Example' }] } });
  let app;
  try {
    await fs.mkdir(path.join(userData, 'songs'), { recursive: true });
    await fs.writeFile(path.join(userData, 'songs', 'library.json'), JSON.stringify({ version: 1, generation: 1, songs: [local('a'), local('b')], schedule: ['a', 'b'] }));
    app = await electron.launch(options(userData));
    let page = await app.firstWindow();
    await app.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      dialog.showMessageBox = async () => ({ response: 0 });
    }, file);
    await navigate(page, 'Songs');
    await page.getByRole('button', { name: 'Save schedule', exact: true }).click();
    await page.getByText(/Schedule saved:/).waitFor();
    const saved = await fs.readFile(file, 'utf8');
    assert.deepEqual(JSON.parse(saved).songs.map((item) => item.id), ['a', 'b']);
    assert.equal(saved.includes('Example'), false);
    await page.getByRole('button', { name: 'Move Fictional a down' }).click();
    await page.waitForFunction(async () => (await window.presenter.getSongs()).schedule[0] === 'b');
    await page.getByRole('button', { name: 'Save schedule', exact: true }).click();
    await page.waitForTimeout(300);
    assert.equal(await fs.readFile(file, 'utf8'), saved, 'Cancel must preserve the file');
    await app.close();
    app = await electron.launch(options(userData));
    page = await app.firstWindow();
    await app.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      dialog.showMessageBox = async () => ({ response: 1 });
    }, file);
    await openOutput(app, page);
    await page.evaluate(() => window.presenter.showProjection('Live stays unchanged'));
    await navigate(page, 'Songs');
    await page.getByRole('button', { name: 'Open saved schedule' }).click();
    const open = page.getByRole('dialog', { name: 'Open saved schedule' });
    assert.deepEqual(await open.locator('li').allTextContents(), ['Fictional a', 'Fictional b']);
    const before = await page.evaluate(() => window.presenter.getProjection());
    await page.evaluate(async () => {
      const current = await window.presenter.getSongs();
      current.schedule = [];
      await window.presenter.updateSongs(current, current.generation);
    });
    await open.getByRole('button', { name: 'Replace current schedule' }).click();
    await open.getByText('The song library changed. Open the schedule again.').waitFor();
    assert.deepEqual((await page.evaluate(() => window.presenter.getSongs())).schedule, []);
    await open.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Open saved schedule' }).click();
    await open.getByRole('button', { name: 'Replace current schedule' }).click();
    await page.waitForFunction(async () => (await window.presenter.getSongs()).schedule[0] === 'a');
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).version, before.version);
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).text, 'Live stays unchanged');
    assert.equal((await page.evaluate(() => window.presenter.getSongs())).version, 1);
    await page.getByRole('button', { name: 'Move Fictional a down' }).click();
    await page.waitForFunction(async () => (await window.presenter.getSongs()).schedule[0] === 'b');
    await page.getByRole('button', { name: 'Save schedule', exact: true }).click();
    await page.waitForFunction(() => document.body.textContent.includes('Schedule saved:'));
    assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).songs.map((item) => item.id), ['b', 'a']);
    await fs.writeFile(file, JSON.stringify({ format: 'bethel-presenter-schedule', version: 1, songs: [{ kind: 'local', id: 'missing', title: 'Missing song' }] }));
    await page.getByRole('button', { name: 'Open saved schedule' }).click();
    await page.getByText('Missing song — missing').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Replace current schedule' }).isDisabled(), true);
    await page.getByRole('dialog', { name: 'Open saved schedule' }).getByRole('button', { name: 'Close' }).click();
    await fs.writeFile(file, '{"format":"bethel-presenter-schedule","version":2,"songs":[]}');
    await page.getByRole('button', { name: 'Open saved schedule' }).click();
    await page.getByText('Unsupported or invalid schedule file.').waitFor();
    assert.deepEqual((await page.evaluate(() => window.presenter.getSongs())).schedule, ['b', 'a']);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
    await fs.rm(files, { recursive: true, force: true });
  }
});

test('old in-app schedules are removed only after explicit confirmation', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-legacy-schedules-'));
  const song = { id: 'a', origin: 'local', website: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
    local: { title: 'Example', titleTamil: null, author: null, copyright: null, slides: [{ kind: 'Verse', label: 'Verse', text: 'Example' }] } };
  let app;
  try {
    await fs.mkdir(path.join(userData, 'songs'), { recursive: true });
    await fs.writeFile(path.join(userData, 'songs', 'library.json'), JSON.stringify({ version: 3, generation: 1, songs: [song],
      schedule: ['a'], savedSchedules: [{ name: 'Old', songs: [{ id: 'a', title: 'Example' }] }] }));
    app = await electron.launch(options(userData));
    let page = await app.firstWindow();
    await navigate(page, 'Songs');
    await page.getByRole('dialog', { name: 'Previous saved schedules' }).getByRole('button', { name: 'Keep for now' }).click();
    assert.equal((await page.evaluate(() => window.presenter.getSongs())).savedSchedules.length, 1);
    await app.close();
    app = await electron.launch(options(userData));
    page = await app.firstWindow();
    await navigate(page, 'Songs');
    await page.getByRole('dialog', { name: 'Previous saved schedules' }).getByRole('button', { name: 'Remove old saved schedules' }).click();
    await page.waitForFunction(async () => (await window.presenter.getSongs()).savedSchedules.length === 0);
    assert.deepEqual((await page.evaluate(() => window.presenter.getSongs())).schedule, ['a']);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('schedule website references match stable website identities across libraries', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-website-schedule-'));
  const files = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-website-schedule-file-'));
  const file = path.join(files, 'website.json');
  const base = { id: 'website-song', version: 1, revision: null, title: 'Website fixture', titleTamil: null, author: null, copyright: null,
    publicationStatus: 'unknown', reviewStatus: 'reviewed', warnings: [], sections: [{ kind: 'verse', label: 'Verse', text: 'Website lyrics' }] };
  const song = { id: 'local-id-a', origin: 'website', local: null, website: { libraryId: 'site-library', base, incoming: null },
    hidden: false, acknowledged: false, reviewed: false, issues: [] };
  let app;
  try {
    await fs.mkdir(path.join(userData, 'songs'), { recursive: true });
    await fs.writeFile(path.join(userData, 'songs', 'library.json'), JSON.stringify({ version: 1, generation: 1, songs: [song], schedule: [song.id] }));
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await app.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, file);
    await navigate(page, 'Songs');
    await page.getByRole('button', { name: 'Save schedule', exact: true }).click();
    await page.getByText(/Schedule saved:/).waitFor();
    const contents = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.deepEqual(contents.songs, [{ kind: 'website', libraryId: 'site-library', songId: 'website-song', title: 'Website fixture' }]);
    await page.evaluate(async () => {
      const current = await window.presenter.getSongs();
      current.songs[0].id = 'local-id-b';
      current.schedule = [];
      await window.presenter.updateSongs(current, current.generation);
    });
    await page.getByRole('button', { name: 'Open saved schedule' }).click();
    const preview = page.getByRole('dialog', { name: 'Open saved schedule' });
    assert.deepEqual(await preview.locator('li').allTextContents(), ['Website fixture']);
    await preview.getByRole('button', { name: 'Replace current schedule' }).click();
    await page.waitForFunction(async () => (await window.presenter.getSongs()).schedule[0] === 'local-id-b');
    await page.evaluate(async () => {
      const current = await window.presenter.getSongs();
      current.songs[0].hidden = true;
      current.schedule = [];
      await window.presenter.updateSongs(current, current.generation);
    });
    await page.getByRole('button', { name: 'Open saved schedule' }).click();
    await page.getByText('Website fixture — hidden').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Replace current schedule' }).isDisabled(), true);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
    await fs.rm(files, { recursive: true, force: true });
  }
});

test('two distinct Enter presses send the selected song live without reacting to held repeats', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-song-enter-'));
  const song = { id: 'song', origin: 'local', website: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
    local: { title: 'Fictional keyboard song', titleTamil: null, author: null, copyright: null,
      slides: [{ kind: 'Verse', label: 'Verse', text: 'Fictional keyboard lyrics' }] } };
  let app;
  try {
    await fs.mkdir(path.join(userData, 'songs'), { recursive: true });
    await fs.writeFile(path.join(userData, 'songs', 'library.json'), JSON.stringify({ version: 1, generation: 1, songs: [song], schedule: ['song'] }));
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    const output = await openOutput(app, page);
    await navigate(page, 'Songs');
    const button = page.locator('.song-library .song-row-button');
    await button.focus();
    await page.keyboard.press('Enter');
    await page.locator('.song-preview h2').filter({ hasText: 'Fictional keyboard song' }).waitFor();
    await button.dispatchEvent('keydown', { key: 'Enter', repeat: true, bubbles: true });
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).status, 'blank');
    await page.keyboard.press('Enter');
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Fictional keyboard lyrics');
    await page.waitForFunction(() => document.activeElement?.classList.contains('song-live'));
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('song double-click focuses Live only after success and never steals later focus', { timeout: 90000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-song-focus-'));
  const song = { id: 'song', origin: 'local', website: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
    local: { title: 'Focus fixture', titleTamil: null, author: null, copyright: null,
      slides: [{ kind: 'Verse', label: 'Verse', text: 'Focus fixture lyrics' }] } };
  let app;
  try {
    await fs.mkdir(path.join(userData, 'songs'), { recursive: true });
    await fs.writeFile(path.join(userData, 'songs', 'library.json'), JSON.stringify({ version: 1, generation: 1, songs: [song], schedule: [] }));
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await navigate(page, 'Songs');
    const row = page.locator('.song-library .song-row-button');
    await row.dblclick();
    await page.getByText('Start output before sending a song live.').waitFor();
    assert.equal(await row.evaluate((element) => document.activeElement === element), true);
    const output = await openOutput(app, page);
    await app.evaluate(({ ipcMain }) => {
      const original = ipcMain._invokeHandlers.get('projection:show-song');
      ipcMain.removeHandler('projection:show-song');
      ipcMain.handle('projection:show-song', async (...args) => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        return original(...args);
      });
    });
    await row.dblclick();
    const search = page.getByRole('searchbox', { name: 'Search songs' });
    await search.focus();
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Focus fixture lyrics');
    await page.waitForTimeout(100);
    assert.equal(await search.evaluate((element) => document.activeElement === element), true);
    await row.dblclick();
    await page.waitForFunction(() => document.activeElement?.classList.contains('song-live'));
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('recent Bible references record rendered verses and remain session-only', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-bible-recent-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    let page = await app.firstWindow();
    await navigate(page, 'Bible');
    await page.getByRole('button', { name: 'Select verse 1', exact: true }).click();
    assert.deepEqual(await page.evaluate(() => window.presenter.getRecentBibleReferences()), []);
    const output = await openOutput(app, page);
    await page.getByRole('button', { name: 'Select verse 1', exact: true }).click();
    await page.waitForFunction(async () => (await window.presenter.getRecentBibleReferences()).length === 1);
    await page.waitForFunction(() => document.getElementById('bible-recent-trigger')?.textContent.includes('1'));
    await app.evaluate(({ ipcMain }) => {
      const original = ipcMain.listeners('projection:layout')[0];
      if (!original) throw new Error('Projection layout listener is missing.');
      const overflow = (event, version, tooSmall) => original(event, version, tooSmall, true);
      globalThis.testLayoutListeners = { original, overflow };
      ipcMain.removeListener('projection:layout', original);
      ipcMain.on('projection:layout', overflow);
    });
    await page.evaluate(async () => {
      const state = await window.presenter.getProjection();
      await window.presenter.showBibleProjection({ ...state.bible, text: 'Synthetic overflow', reference: 'Synthetic 9:9',
        location: { book: 1, chapter: 9, verse: 9 } });
    });
    await page.getByText('The current slide does not fit on the output screen. Blank it and use shorter content.').waitFor();
    assert.equal((await page.evaluate(() => window.presenter.getRecentBibleReferences())).length, 1);
    await app.evaluate(({ ipcMain }) => {
      const { original, overflow } = globalThis.testLayoutListeners;
      ipcMain.removeListener('projection:layout', overflow);
      ipcMain.on('projection:layout', original);
      delete globalThis.testLayoutListeners;
    });
    await page.getByRole('button', { name: 'Select verse 1', exact: true }).click();
    await page.waitForFunction(() => document.getElementById('bible-recent-trigger')?.textContent.includes('1'));
    await page.locator('#bible-recent-trigger').click();
    const recent = page.getByRole('dialog', { name: 'Recent Bible references' });
    assert.equal(await recent.locator('.bible-recent-list button').count(), 1);
    await page.evaluate(async () => {
      const state = await window.presenter.getProjection();
      await window.presenter.showBibleProjection({ ...state.bible, text: 'Synthetic verse', reference: 'Synthetic 1:2',
        location: { book: 1, chapter: 1, verse: 2 } });
    });
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Synthetic verse');
    await recent.getByText('Recent references changed.').waitFor();
    assert.equal(await recent.locator('.bible-recent-list button').count(), 1);
    await recent.getByRole('button', { name: 'Refresh' }).click();
    assert.equal(await recent.locator('.bible-recent-list button').count(), 2);
    await recent.locator('.bible-recent-list button').nth(1).click();
    await page.waitForFunction(async () => (await window.presenter.getRecentBibleReferences())[0]?.verse === 1);
    await page.getByRole('button', { name: 'Chapter 2', exact: true }).click();
    await page.getByRole('button', { name: 'Select verse 1', exact: true }).click();
    await page.waitForFunction(async () => (await window.presenter.getRecentBibleReferences())[0]?.chapter === 2);
    await page.waitForFunction(() => document.getElementById('bible-recent-trigger')?.textContent.includes('3'));
    await openOutputSettings(page);
    await page.getByLabel('Output font').selectOption('noto');
    await page.getByRole('button', { name: 'Close output settings', exact: true }).click();
    await page.locator('#bible-recent-trigger').click();
    await recent.locator('.bible-recent-list button').nth(1).click();
    await page.waitForFunction(async () => (await window.presenter.getProjection()).bible?.location?.chapter === 1);
    await output.waitForFunction(() => document.querySelector('.projection-content')?.getAttribute('data-font') === 'noto');
    await page.getByRole('button', { name: 'Blank output' }).click();
    assert.equal((await page.evaluate(() => window.presenter.getRecentBibleReferences())).length, 3);
    await stopOutput(page);
    assert.equal((await page.evaluate(() => window.presenter.getRecentBibleReferences())).length, 3);
    await app.close();
    app = await electron.launch(options(userData));
    page = await app.firstWindow();
    assert.deepEqual(await page.evaluate(() => window.presenter.getRecentBibleReferences()), []);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('Bible Live snapshot retains both translations independently of projector language', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-bible-snapshot-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await navigate(page, 'Bible');
    const output = await openOutput(app, page);
    await openOutputSettings(page);
    await page.getByLabel('Verse text').selectOption('primary');
    await page.getByRole('button', { name: 'Close output settings', exact: true }).click();
    const verse = (await page.evaluate(() => window.presenter.getBibleVerses(1, 1))).find((item) => item.number === 1);
    assert.ok(verse.primary && verse.secondary);
    await page.getByRole('button', { name: 'Select verse 1', exact: true }).click();
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent);
    const snapshot = (await page.evaluate(() => window.presenter.getProjection())).bible;
    assert.equal(snapshot.text, verse.primary.trim());
    assert.equal(snapshot.translations.primary.text, verse.primary);
    assert.equal(snapshot.translations.secondary.text, verse.secondary);
    await openOutputSettings(page);
    await page.getByLabel('Verse text').selectOption('secondary');
    assert.deepEqual((await page.evaluate(() => window.presenter.getProjection())).bible, snapshot);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('Bible output fits the complete Esther 8:9 in single and bilingual widescreen layouts', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-bible-esther-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await navigate(page, 'Bible');
    const output = await openOutput(app, page);
    await output.setViewportSize({ width: 1440, height: 810 });
    const verse = (await page.evaluate(() => window.presenter.getBibleVerses(17, 8))).find((entry) => entry.number === 9);
    assert.ok(verse.primary && verse.secondary);
    const translations = {
      primary: { text: verse.primary, reference: 'Esther 8:9' },
      secondary: { text: verse.secondary, reference: 'Esther 8:9' },
    };
    for (const verseRole of ['primary', 'secondary', 'both']) {
      const texts = verseRole === 'both' ? [verse.primary, verse.secondary] : [verse[verseRole]];
      await page.evaluate(({ verseRole, texts, translations }) => window.presenter.showBibleProjection({
        text: texts.join('\n\n'), reference: 'Esther 8:9', primaryId: 'fixture-primary', secondaryId: 'fixture-secondary',
        appearance: { font: 'baloo-classic', shadow: false, secondaryFont: 'inter' }, verseRole, translations,
      }), { verseRole, texts, translations });
      await output.waitForFunction((count) => document.querySelectorAll('.bible-verse').length === count, texts.length);
      await output.waitForFunction((expected) => [...document.querySelectorAll('.bible-verse')]
        .every((element, index) => element.textContent === expected[index]), texts);
      const dimensions = await output.evaluate(() => ({
        referenceTop: document.querySelector('.projection-reference').getBoundingClientRect().top,
        bodyTop: document.querySelector('.bible-regions').getBoundingClientRect().top,
        regions: [...document.querySelectorAll('.bible-region')].map((region) => {
          const text = region.querySelector('.bible-verse');
          return { width: text.scrollWidth, height: text.scrollHeight, availableWidth: region.clientWidth,
            availableHeight: region.clientHeight, font: parseFloat(getComputedStyle(text).fontSize) };
        }),
      }));
      assert.ok(dimensions.referenceTop < dimensions.bodyTop);
      assert.equal(await output.locator('.bible-region[data-font="inter"]').count(), verseRole === 'primary' ? 0 : 1);
      assert.equal((await page.evaluate(() => window.presenter.getProjection())).bible.appearance.secondaryFont, 'inter');
      for (const region of dimensions.regions) {
        assert.ok(region.width <= region.availableWidth && region.height <= region.availableHeight, JSON.stringify(region));
        assert.ok(region.font > 0);
      }
    }
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('song workspace keeps Preview, Live and navigation distinct across layouts', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-song-workspace-'));
  const local = (id, title) => ({
    id, origin: 'local', website: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
    local: { title, titleTamil: null, author: null, copyright: null, slides: [
      { kind: 'Verse', label: 'Verse 1', text: `${title} first` },
      { kind: 'Chorus', label: 'Chorus', text: `${title} second` },
    ] },
  });
  const library = { version: 1, generation: 1, songs: [local('a', 'Fictional alpha'), local('b', 'Fictional beta')], schedule: ['a'] };
  let app;
  try {
    await fs.mkdir(path.join(userData, 'songs'), { recursive: true });
    await fs.writeFile(path.join(userData, 'songs', 'library.json'), JSON.stringify(library));
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    const output = await openOutput(app, page);
    await openOutputSettings(page);
    await page.getByLabel('Output font').selectOption('baloo-classic');
    await page.getByLabel('Show song section label on projector').check();
    await page.getByRole('button', { name: 'Close output settings' }).click();
    await page.getByRole('button', { name: 'Navigation menu' }).click();
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Songs' }).click();
    assert.equal(await page.getByRole('button', { name: 'Manage songs' }).isVisible(), true);
    const sidebarWidth = (await page.locator('.song-sidebar').boundingBox()).width;
    await page.getByRole('separator', { name: 'Resize library and preview' }).press('ArrowRight');
    assert.ok((await page.locator('.song-sidebar').boundingBox()).width > sidebarWidth);
    await page.locator('.song-schedule .song-row-button').click();
    await page.locator('.song-preview .song-tile').nth(1).click();
    await page.getByRole('button', { name: 'Go Live' }).click();
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Fictional alpha second');
    assert.equal(await output.locator('.projection-content').getAttribute('data-font'), 'baloo-classic');
    assert.equal(await output.locator('.projection-reference').textContent(), 'Chorus');
    await openOutputSettings(page);
    await page.getByLabel('Show song section label on projector').uncheck();
    await page.getByRole('button', { name: 'Close output settings' }).click();
    assert.equal(await output.locator('.projection-reference').textContent(), 'Chorus', 'Changing the preference must not alter Live');
    await page.locator('.song-library').getByRole('button', { name: 'Fictional beta' }).click();
    assert.equal(await output.locator('.projection-text').textContent(), 'Fictional alpha second');
    assert.equal(await page.locator('.song-live .song-tile.chosen').textContent().then((text) => text.includes('ON PROJECTOR')), true);
    await page.getByRole('searchbox', { name: 'Search songs' }).fill('beta');
    assert.equal(await page.locator('.song-library .song-row-button mark').textContent(), 'beta');
    assert.equal(await page.locator('.song-preview h2 mark').textContent(), 'beta');
    await page.getByRole('radio', { name: 'Title + lyrics' }).check();
    await page.getByRole('searchbox', { name: 'Search songs' }).fill('beta second');
    assert.equal(await page.locator('.song-library .song-row-button').count(), 1);
    assert.equal(await page.locator('.song-preview .song-tile mark').textContent(), 'beta second');
    assert.equal(await output.locator('mark').count(), 0);
    assert.equal(await output.locator('.projection-text').textContent(), 'Fictional alpha second');
    await page.getByRole('button', { name: 'Blank output' }).click();
    await page.locator('.song-live .song-tile.held').getByText('HIDDEN BY BLANK').waitFor();
    await page.getByRole('switch', { name: 'Dark mode' }).click();
    assert.equal(await page.locator('.app').getAttribute('data-theme'), 'dark');
    await page.setViewportSize({ width: 800, height: 600 });
    await page.locator('.song-live').scrollIntoViewIfNeeded();
    assert.equal(await page.locator('.song-live').isVisible(), true);
    assert.equal(await page.getByRole('button', { name: 'Go Live' }).isVisible(), true);
    assert.deepEqual(await page.evaluate(() => window.presenter.getSongs()), library);
    await page.getByRole('button', { name: 'Navigation menu' }).click();
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Bible' }).click();
    assert.equal(await page.getByRole('button', { name: 'Manage songs' }).count(), 0);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('pasted local song supports labeled slides and persists when reopened', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-song-entry-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await navigate(page, 'Songs');
    await page.getByRole('button', { name: 'Manage songs' }).click();
    await page.getByRole('button', { name: '+ New local song' }).click();
    const editor = page.getByRole('dialog', { name: 'New local song' });
    await editor.getByLabel('Song title', { exact: true }).fill('Fictional new song');
    await editor.getByLabel('Type or paste the whole song').fill('Verse 1\nFirst line\n\nChorus words');
    await editor.getByRole('button', { name: 'Generate slides' }).click();
    await editor.getByRole('button', { name: 'Use first line as label' }).click();
    await editor.getByLabel('Section type').nth(1).selectOption('Chorus');
    await editor.getByRole('button', { name: 'Add local song' }).click();
    await editor.waitFor({ state: 'hidden' });
    const saved = await page.evaluate(() => window.presenter.getSongs());
    assert.deepEqual(saved.songs[0].local.slides, [
      { kind: 'Verse', label: 'Verse 1', text: 'First line' },
      { kind: 'Chorus', label: 'Chorus', text: 'Chorus words' },
    ]);
    await app.close();
    app = await electron.launch(options(userData));
    const reopened = await app.firstWindow();
    const persisted = await reopened.evaluate(() => window.presenter.getSongs());
    assert.deepEqual(persisted, saved);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('whole-pane arrows and single-click Live preserve snapshots and control focus', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-pane-navigation-'));
  const song = (id) => ({ id, origin: 'local', website: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
    local: { title: `Fictional ${id}`, titleTamil: null, author: null, copyright: null,
      slides: [1, 2, 3].map((n) => ({ kind: 'Verse', label: `Verse ${n}`, text: `${id} stanza ${n}` })) } });
  const library = { version: 1, generation: 1, songs: [song('alpha'), song('beta')], schedule: ['alpha', 'beta'] };
  let app;
  try {
    await fs.mkdir(path.join(userData, 'songs'));
    await fs.writeFile(path.join(userData, 'songs', 'library.json'), JSON.stringify(library));
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await page.context().setOffline(true);
    const output = await openOutput(app, page);
    await navigate(page, 'Songs');
    const schedule = page.locator('.song-schedule');
    await schedule.getByRole('heading').click();
    await page.keyboard.press('ArrowDown');
    await page.locator('.song-preview h2').filter({ hasText: 'Fictional alpha' }).waitFor();
    await schedule.getByRole('heading').click();
    await page.keyboard.press('ArrowDown');
    await page.locator('.song-preview h2').filter({ hasText: 'Fictional beta' }).waitFor();
    const libraryPane = page.locator('.song-library');
    await libraryPane.getByRole('heading').click();
    await page.keyboard.press('ArrowDown');
    await page.locator('.song-preview h2').filter({ hasText: 'Fictional alpha' }).waitFor();
    const preview = page.locator('.song-preview');
    await preview.getByLabel('Song preview output').click();
    await page.keyboard.press('ArrowDown');
    await preview.locator('.song-tile.chosen').filter({ hasText: 'alpha stanza 2' }).waitFor();
    assert.equal(await output.locator('.projection-text').count(), 0);
    await page.getByRole('button', { name: 'Go Live', exact: false }).click();
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'alpha stanza 2');
    const live = page.locator('.song-live');
    await live.getByRole('heading').click();
    assert.equal(await output.locator('.projection-text').textContent(), 'alpha stanza 2');
    assert.notEqual(await live.evaluate((el) => getComputedStyle(el).boxShadow), 'none');
    assert.equal(await page.getByText('↑↓ ACTIVE', { exact: true }).count(), 0);
    await page.keyboard.press('ArrowDown');
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'alpha stanza 3');
    assert.match(await preview.locator('.song-tile.chosen').innerText(), /alpha stanza 2/);
    await live.locator('.song-tile').first().click();
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'alpha stanza 1');
    await page.getByRole('button', { name: 'Blank output' }).click();
    await live.getByLabel('Live output', { exact: true }).click();
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).status, 'blank');
    await page.keyboard.press('ArrowDown');
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'alpha stanza 2');
    await page.getByRole('searchbox').fill('no matching song');
    await libraryPane.getByRole('heading').click();
    await page.keyboard.press('ArrowDown');
    assert.equal(await libraryPane.evaluate((el) => el === document.activeElement), true);
    await page.getByRole('searchbox').fill('');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.getByRole('searchbox').evaluate((el) => el === document.activeElement), true);
    await stopOutput(page);
    await live.getByRole('heading').click();
    await page.keyboard.press('ArrowDown');
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).status, 'stopped');
    assert.deepEqual(await page.evaluate(() => window.presenter.getSongs()), library);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('master settings, startup modal and keyboard bindings persist without changing Live', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-master-settings-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await page.context().setOffline(true);
    await navigate(page, 'Settings');
    assert.equal(await page.getByRole('region', { name: 'Controls' }).isVisible(), false);
    assert.deepEqual(await page.getByRole('tab').allTextContents(), ['Display', 'Bible', 'Songs', 'Sync', 'Remote', 'Keyboard']);
    await page.setViewportSize({ width: 1600, height: 900 });
    assert.ok((await page.locator('.master-settings').boundingBox()).width > 1500);
    await page.getByRole('radio').first().check();
    await page.getByRole('button', { name: 'Start output', exact: true }).click();
    const modal = page.getByRole('dialog', { name: 'Start output' });
    assert.equal(await modal.getByRole('radio').first().isChecked(), true);
    await modal.getByRole('button', { name: 'Cancel' }).click();
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).status, 'stopped');
    const output = await openOutput(app, page);
    await page.getByLabel('Practice text').fill('Fictional settings slide');
    await page.getByRole('button', { name: 'Show practice slide Live' }).click();
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Fictional settings slide');
    await page.getByRole('tab', { name: 'Bible', exact: true }).click();
    await page.getByRole('combobox', { name: 'Verse text', exact: true }).selectOption('primary');
    await page.getByRole('combobox', { name: 'Reference', exact: true }).selectOption('secondary');
    assert.equal(await output.locator('.projection-text').textContent(), 'Fictional settings slide');
    await page.getByRole('tab', { name: 'Keyboard', exact: true }).click();
    await page.getByRole('button', { name: 'Assign shortcut for Blank output', exact: true }).click();
    await page.keyboard.press('Control+Shift+F7');
    await page.getByText('Ctrl + Shift + F7', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Assign shortcut for Stop output', exact: true }).click();
    await page.keyboard.press('Control+Shift+F7');
    await page.getByText(/Already assigned to Blank output/).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Display', exact: true }).click();
    await page.getByLabel('Practice text').focus();
    await page.keyboard.press('Control+Shift+F7');
    assert.equal((await page.evaluate(() => window.presenter.getProjection())).status, 'live');
    await page.getByRole('tab', { name: 'Display', exact: true }).focus();
    await page.keyboard.press('Control+Shift+F7');
    await page.locator('.output-status').filter({ hasText: /^BLANK$/ }).waitFor();
    await page.getByRole('tab', { name: 'Songs', exact: true }).click();
    await page.getByRole('button', { name: 'Open import & backup' }).click();
    await page.getByRole('dialog', { name: 'Import & backup' }).waitFor();
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await openOutputSettings(page);
    const quick = page.locator('.output-drawer');
    assert.equal(await quick.getByLabel('Verse text', { exact: true }).count(), 0);
    assert.equal(await quick.getByRole('heading', { name: /^(Selected slide|Live output preview|Practice slide)$/ }).count(), 0);
    await quick.getByRole('button', { name: 'Close output settings' }).click();
    await navigate(page, 'Bible');
    await page.getByRole('button', { name: 'Bible settings', exact: true }).click();
    assert.deepEqual(await page.locator('.bible-drawer h3').allTextContents(), ['Output language', 'Bible pair']);
    assert.equal(await page.getByRole('button', { name: 'Choose Bible file' }).count(), 0);
    await page.locator('.bible-drawer').getByLabel('Primary Bible').selectOption({ index: 2 });
    await page.getByText('Choose two different Bibles.').waitFor();
    await page.getByRole('button', { name: 'Close Bible settings' }).click();
    const syncError = await page.evaluate(async () => {
      try { await window.presenter.stageWebsiteSongSync(); return ''; } catch (error) { return error.message; }
    });
    assert.match(syncError, /Save the website address/);
    // Settings saved before the four newer service shortcuts existed must still load.
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('bethel-presenter-shortcuts-v1'));
      for (const slot of ['offering', 'testimonies', 'godsWord', 'dedication', 'weddingBanns']) delete saved[slot];
      localStorage.setItem('bethel-presenter-shortcuts-v1', JSON.stringify(saved));
    });
    await app.close();
    app = await electron.launch(options(userData));
    const reopened = await app.firstWindow();
    await navigate(reopened, 'Settings');
    await reopened.getByRole('tab', { name: 'Bible', exact: true }).click();
    assert.equal(await reopened.getByRole('combobox', { name: 'Verse text', exact: true }).inputValue(), 'primary');
    assert.equal(await reopened.getByRole('combobox', { name: 'Reference', exact: true }).inputValue(), 'secondary');
    await reopened.getByRole('tab', { name: 'Keyboard', exact: true }).click();
    await reopened.getByText('Ctrl + Shift + F7', { exact: true }).waitFor();
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('retains a 1001-slide v1 website song and blocks Live until a local edit is shortened', { timeout: 120000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-song-live-limit-'));
  const largeBase = {
    id: 'large-website-song', version: 1, revision: null, title: 'Large fictional song',
    titleTamil: null, author: null, copyright: null, publicationStatus: 'unknown', reviewStatus: 'reviewed', warnings: [],
    sections: [{ kind: 'verse', label: 'Verse 1', text: Array(1001).fill('Fictional verse').join('\n\n') }],
  };
  const normalBase = { ...largeBase, id: 'normal-song', title: 'Normal fictional song',
    sections: [{ kind: 'verse', label: 'Verse 1', text: 'Previous Live snapshot' }] };
  const makeSong = (id, base) => ({ id, origin: 'website', local: null,
    website: { libraryId: 'fictional-library', base, incoming: null },
    hidden: false, acknowledged: false, reviewed: false, issues: [] });
  const library = { version: 1, generation: 1,
    songs: [makeSong('large', largeBase), makeSong('normal', normalBase)], schedule: ['large'] };
  let app;
  try {
    await fs.mkdir(path.join(userData, 'songs'), { recursive: true });
    await fs.writeFile(path.join(userData, 'songs', 'library.json'), JSON.stringify(library));
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    const output = await openOutput(app, page);
    await page.getByRole('button', { name: 'Navigation menu' }).click();
    await page.getByRole('navigation').getByRole('button', { name: /Songs/ }).click();
    await page.locator('.song-library').getByRole('button', { name: 'Normal fictional song', exact: true }).dblclick();
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Previous Live snapshot');
    const large = page.locator('.song-library').getByRole('button', { name: 'Large fictional song', exact: true });
    await large.click();
    await page.getByText(/This song has 1001 slides\. Live supports at most 1,000/).first().waitFor();
    assert.equal(await page.getByRole('button', { name: 'Go Live' }).isDisabled(), true);
    await large.dblclick();
    await page.getByText(/This song has 1001 slides\. Live supports at most 1,000/).first().waitFor();
    assert.equal(await output.locator('.projection-text').textContent(), 'Previous Live snapshot');
    assert.deepEqual(await page.evaluate(() => window.presenter.getSongs()), library);
    await page.getByRole('button', { name: 'Manage songs' }).click();
    await page.getByRole('button', { name: 'Edit song here' }).click();
    await page.getByText(/Reduce it to 1,000 or fewer before saving/).waitFor();
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('.song-edit-card').last().getByRole('button', { name: 'Remove', exact: true }).click();
    await page.getByRole('button', { name: 'Save local changes' }).click();
    await page.getByText('Song saved locally. Live output is unchanged.').waitFor();
    const saved = await page.evaluate(() => window.presenter.getSongs());
    assert.deepEqual(saved.songs[0].website.base, largeBase);
    assert.equal(saved.songs[0].local.slides.length, 1000);
    assert.deepEqual(saved.schedule, ['large']);
    assert.equal(await output.locator('.projection-text').textContent(), 'Previous Live snapshot');
    assert.equal(await page.getByRole('button', { name: 'Go Live' }).isEnabled(), true);
    await page.getByRole('button', { name: 'Go Live' }).click();
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Fictional verse');
    await app.close();
    app = await electron.launch(options(userData));
    const reopened = await app.firstWindow();
    assert.deepEqual(await reopened.evaluate(() => window.presenter.getSongs()), saved);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('service shortcuts keep Intro and Outro fixed and scroll the rest in a narrow window', { timeout: 60000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-service-strip-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 800, height: 600 });
    await openControls(page);
    const track = page.locator('.qs-track');
    assert.deepEqual(await track.locator('.qs-tile').allTextContents(), ['Prayer', 'Offering', 'Announcements',
      'Testimonies', "God's Word", 'Monthly', 'Communion', 'Notice', 'Yearly', 'Dedication', 'Wedding Banns']);
    assert.deepEqual(await page.locator('.qs-end .qs-tile').allTextContents(), ['Intro', 'Outro']);
    const earlier = page.getByRole('button', { name: 'Earlier service shortcuts' });
    const later = page.getByRole('button', { name: 'Later service shortcuts' });
    assert.equal(await earlier.isDisabled(), true);
    const outro = await page.locator('.qs-end').last().boundingBox();
    assert.ok(outro.x + outro.width <= 800);
    await later.click();
    await page.waitForFunction(() => document.querySelector('.qs-track').scrollLeft > 100);
    assert.equal(await earlier.isEnabled(), true);
    const position = await track.evaluate((element) => element.scrollLeft);
    await track.hover();
    await page.mouse.wheel(0, -2000);
    await page.waitForFunction((before) => document.querySelector('.qs-track').scrollLeft < before, position);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

async function openOutput(app, control) {
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.prototype.show = function () {}; });
  const window = app.waitForEvent('window');
  await startOutput(control);
  const output = await window;
  await output.locator('.projection-screen').waitFor({ state: 'attached' });
  await control.locator('.output-status').filter({ hasText: /^BLANK$/ }).waitFor();
  return output;
}

async function startOutput(control) {
  await control.getByRole('button', { name: 'Start output', exact: true }).click();
  const dialog = control.getByRole('dialog', { name: 'Start output' });
  await dialog.locator('input[name="start-output-screen"]').first().check();
  await dialog.getByRole('button', { name: 'Start output', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
}

async function openControls(page) {
  if (!await page.getByRole('region', { name: 'Controls', exact: true }).isVisible()) await page.locator('.qb-handle').click();
}

async function openOutputSettings(page) {
  await openControls(page);
  await page.getByRole('button', { name: 'Output settings', exact: true }).click();
}

// Stop is a two-press control with short guards against accidental double clicks.
async function stopOutput(page) {
  await page.waitForTimeout(750);
  await page.getByRole('button', { name: 'Stop output', exact: true }).click();
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: 'Sure? Stop' }).click();
}

async function shortcut(page, name) {
  await openControls(page);
  await page.getByRole('region', { name: 'Controls', exact: true }).getByRole('button', { name, exact: true }).click();
}

async function navigate(control, name) {
  await control.getByRole('button', { name: 'Navigation menu' }).click();
  await control.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name, exact: true }).click();
}

async function assertLogoLoops(output) {
  const logo = output.locator('.slide-logo.animated');
  await logo.waitFor({ state: 'visible' });
  await output.waitForTimeout(14500);
  const before = await logo.screenshot();
  await output.waitForTimeout(2500);
  const after = await logo.screenshot();
  assert.equal(before.equals(after), false, 'The logo should continue animating after its first cycle.');
}

test('does not offer to discard a website base when no local override exists', async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-song-conflict-test-'));
  const base = {
    id: 'website-song', version: 1, revision: null, title: 'Base fixture',
    titleTamil: null, author: null, copyright: null, publicationStatus: 'unknown', reviewStatus: 'reviewed', warnings: [],
    sections: [{ kind: 'verse', label: 'Verse 1', text: 'Original fixture' }],
  };
  const library = {
    version: 1, generation: 1,
    songs: [{
      id: 'presenter-song', origin: 'website', local: null,
      website: { libraryId: 'website-library', base, incoming: { ...base, version: 2, title: 'Incoming fixture' } },
      hidden: false, acknowledged: false, reviewed: false, issues: [],
    }],
    schedule: ['presenter-song'],
  };
  let app;
  try {
    await fs.mkdir(path.join(userData, 'songs'));
    await fs.writeFile(path.join(userData, 'songs', 'library.json'), JSON.stringify(library));
    app = await electron.launch(options(userData));
    const page = await app.firstWindow();
    await page.getByRole('button', { name: 'Navigation menu' }).click();
    await page.getByRole('navigation').getByRole('button', { name: /Songs/ }).click();
    await page.locator('.song-library').getByRole('button', { name: 'Base fixture', exact: true }).click();
    await page.getByText('Website publication: not supplied by older v1 snapshot · Website review: reviewed · Local review: not checked').waitFor();
    await page.getByRole('button', { name: 'Compare website update' }).click();
    assert.equal(await page.getByRole('button', { name: 'Keep local lyrics' }).isDisabled(), true);
    await page.getByText(/leave it unresolved and use a compatible Presenter version/i).waitFor();
    assert.deepEqual(await page.evaluate(() => window.presenter.getSongs()), library);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('recovers simulated v1 song journal interruptions without touching unrelated files', async () => {
  const base = {
    id: 'website-song', version: 1, revision: null, title: 'Base fixture',
    titleTamil: null, author: null, copyright: null, publicationStatus: 'unknown', reviewStatus: 'unverified', warnings: [],
    sections: [{ kind: 'verse', label: 'Verse 1', text: 'Original fixture' }],
  };
  const previous = {
    version: 1, generation: 1,
    songs: [{
      id: 'presenter-song', origin: 'website',
      local: { title: 'Local edit', titleTamil: null, author: null, copyright: null,
        slides: [{ kind: 'Verse', label: 'Verse 1', text: 'Local fixture' }] },
      website: { libraryId: 'website-library', base, incoming: { ...base, version: 2, title: 'Incoming fixture' } },
      hidden: false, acknowledged: true, reviewed: false,
      issues: [{ id: 'fixture-issue', label: 'Verse 1', slide: 0, line: 0, text: 'Local fixture',
        note: 'Fixture note', stale: false, checked: false }],
    }],
    schedule: ['presenter-song'],
  };
  const next = structuredClone(previous);
  next.generation = 2;
  next.songs[0].local.title = 'Updated local edit';
  const backups = [
    'backup-11111111-1111-4111-8111-111111111111.json',
    'backup-22222222-2222-4222-8222-222222222222.json',
    'backup-33333333-3333-4333-8333-333333333333.json',
  ];
  const added = 'backup-44444444-4444-4444-8444-444444444444.json';
  const oldIndex = { version: 1, imports: [], backups };

  for (const phase of ['prepared', 'committed', 'invalid']) {
    const userData = await fs.mkdtemp(path.join(os.tmpdir(), `bethel-journal-${phase}-`));
    const songDir = path.join(userData, 'songs');
    const history = path.join(songDir, 'history');
    const backup = JSON.stringify({ format: 'bethel-presenter-song-backup', version: 1,
      intent: 'presenter-song-backup', createdAt: '2026-12-24T00:00:00.000Z', library: previous });
    const journal = { version: 1, phase: phase === 'invalid' ? 'committed' : phase, previous,
      targetGeneration: phase === 'invalid' ? 3 : 2, oldIndex, additions: { imports: null, backups: added } };
    let app;
    try {
      await fs.mkdir(history, { recursive: true });
      await fs.writeFile(path.join(songDir, 'library.json'), JSON.stringify(next));
      await fs.writeFile(path.join(songDir, 'operation.json'), JSON.stringify(journal));
      await fs.writeFile(path.join(history, 'index.json'), JSON.stringify(oldIndex));
      for (const name of [...backups, added]) await fs.writeFile(path.join(history, name), backup);
      await fs.writeFile(path.join(history, 'unrelated.txt'), 'unrelated fixture');
      app = await electron.launch(options(userData));
      const page = await app.firstWindow();
      if (phase === 'invalid') {
        await assert.rejects(page.evaluate(() => window.presenter.getSongs()), /could not recover/i);
        assert.deepEqual(JSON.parse(await fs.readFile(path.join(songDir, 'library.json'), 'utf8')), next);
        await fs.access(path.join(songDir, 'operation.json'));
        for (const name of [...backups, added]) await fs.access(path.join(history, name));
      } else {
        assert.deepEqual(await page.evaluate(() => window.presenter.getSongs()), phase === 'prepared' ? previous : next);
        await assert.rejects(fs.access(path.join(songDir, 'operation.json')), { code: 'ENOENT' });
        const index = JSON.parse(await fs.readFile(path.join(history, 'index.json'), 'utf8'));
        assert.deepEqual(index.backups, phase === 'prepared' ? backups : [added, backups[0], backups[1]]);
        if (phase === 'prepared') await fs.access(path.join(history, backups[2]));
        else await assert.rejects(fs.access(path.join(history, backups[2])), { code: 'ENOENT' });
      }
      assert.equal(await fs.readFile(path.join(history, 'unrelated.txt'), 'utf8'), 'unrelated fixture');
    } finally {
      if (app) await app.close();
      await fs.rm(userData, { recursive: true, force: true });
    }
  }
});

test('round-trips a synthetic 1000-song v1 library through backup and restore', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-song-roundtrip-'));
  const userData = path.join(root, 'profile');
  const backupPath = path.join(root, 'manual-backup.json');
  const songs = Array.from({ length: 1_000 }, (_, index) => {
    const base = {
      id: `website-${index}`, version: 1, revision: null, title: `Synthetic song ${index}`,
      titleTamil: null, author: null, copyright: null, publicationStatus: 'unknown', reviewStatus: 'unverified', warnings: [],
      sections: Array.from({ length: 6 }, (_, section) => ({
        kind: 'verse', label: `Verse ${section + 1}`,
        text: `Fictional test ${index}-${section}\nசோதனை வரி ஒன்று\nசோதனை வரி இரண்டு`,
      })),
    };
    const local = index % 50 === 0 ? {
      title: `Local edit ${index}`, titleTamil: null, author: null, copyright: null,
      slides: [{ kind: 'Verse', label: 'Verse 1', text: 'Local fictional line' }],
    } : null;
    return {
      id: `presenter-${index}`, origin: 'website', local,
      website: { libraryId: 'website-library', base,
        incoming: index % 100 === 0 ? { ...base, version: 2, title: `Incoming ${index}` } : null },
      hidden: index % 100 === 0, acknowledged: index % 50 === 0, reviewed: false,
      issues: local ? [{ id: `issue-${index}`, label: 'Verse 1', slide: 0, line: 0,
        text: 'Local fictional line', note: 'Fixture note', stale: false, checked: false }] : [],
    };
  });
  const initial = { version: 1, generation: 1, songs, schedule: songs.slice(1, 100).map((song) => song.id) };
  let app;
  try {
    await fs.mkdir(path.join(userData, 'songs'), { recursive: true });
    await fs.writeFile(path.join(userData, 'songs', 'library.json'), JSON.stringify(initial));
    app = await electron.launch(options(userData));
    let page = await app.firstWindow();
    const loaded = await page.evaluate(() => window.presenter.getSongs());
    assert.deepEqual(loaded, initial);
    await app.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, backupPath);
    await page.evaluate(() => window.presenter.exportSongBackup());
    const exported = await fs.readFile(backupPath, 'utf8');
    assert.deepEqual(JSON.parse(exported).library, initial);
    const changed = structuredClone(loaded);
    changed.songs[0].local.title = 'Changed after backup';
    await page.evaluate(({ library, generation }) => window.presenter.updateSongs(library, generation),
      { library: changed, generation: loaded.generation });
    const stage = await page.evaluate(() => window.presenter.stageSongs('restore'));
    assert.equal(stage.count, 1_000);
    const result = await page.evaluate((token) => window.presenter.applyStagedSongs(token), stage.token);
    const expected = { ...initial, generation: 3 };
    assert.deepEqual(result.library, expected);
    assert.equal(await fs.readFile(backupPath, 'utf8'), exported);
    await app.close();
    app = await electron.launch(options(userData));
    page = await app.firstWindow();
    assert.deepEqual(await page.evaluate(() => window.presenter.getSongs()), expected);
    t.diagnostic(`Manual backup UTF-8 bytes: ${Buffer.byteLength(exported)}; 1000 synthetic songs restored and reopened.`);
  } finally {
    if (app) await app.close();
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('opens offline, navigates, and preserves appearance after restart', async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-presenter-test-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    assert.equal(path.resolve(await app.evaluate(({ app }) => app.getPath('userData'))), path.resolve(userData));
    assert.equal(await app.evaluate(({ app }) => app.isPackaged), Boolean(process.env.BETHEL_TEST_EXECUTABLE));
    const page = await app.firstWindow();
    const requests = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.context().setOffline(true);
    await page.getByRole('heading', { name: 'Serve the LORD with gladness.' }).waitFor();
    const defaults = await page.evaluate(() => window.presenter.getBibleLibrary());
    assert.equal(defaults.ready, true);
    assert.deepEqual(defaults.editions.map((edition) => edition.language), ['tamil', 'english']);
    const firstVerses = await page.evaluate(() => window.presenter.getBibleVerses(1, 1));
    assert.ok(firstVerses[0].primary && firstVerses[0].secondary);
    await page.getByRole('switch', { name: 'Dark mode' }).click();
    assert.equal(await page.locator('.app').getAttribute('data-theme'), 'dark');
    await page.reload();
    await page.getByRole('heading', { name: 'Serve the LORD with gladness.' }).waitFor();
    assert.equal(await page.locator('.app').getAttribute('data-theme'), 'dark');
    await page.getByRole('button', { name: 'Navigation menu' }).click();
    await page.getByRole('navigation').getByRole('button', { name: /Songs/ }).click();
    await page.getByText('No songs found.').waitFor();
    assert.equal(requests.some((url) => /^https?:/i.test(url)), false);
    await app.close();
    app = await electron.launch(options(userData));
    const reopened = await app.firstWindow();
    await reopened.getByRole('heading', { name: 'Serve the LORD with gladness.' }).waitFor();
    assert.equal(await reopened.locator('.app').getAttribute('data-theme'), 'dark');
    await reopened.getByRole('switch', { name: 'Dark mode' }).click();
    assert.equal(await reopened.locator('.app').getAttribute('data-theme'), 'light');
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('practice output starts blank, restores on explicit stop, and stops safely', async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-projection-test-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const control = await app.firstWindow();
    const output = await openOutput(app, control);
    assert.equal(await output.locator('.projection-text').count(), 0);
    assert.equal(await output.locator('.projection-screen').evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(0, 0, 0)');
    assert.equal(await output.evaluate(async () => {
      try { await window.presenter.showProjection('Unauthorized'); return false; } catch { return true; }
    }), true);
    await navigate(control, 'Settings');
    await control.getByLabel('Practice text').fill('First slide');
    await control.getByRole('button', { name: 'Show practice slide Live' }).click();
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'First slide');
    await control.getByLabel('Practice text').fill('Next slide');
    assert.equal(await output.locator('.projection-text').textContent(), 'First slide');
    await control.getByRole('button', { name: 'Blank output' }).click();
    await output.waitForFunction(() => !document.querySelector('.projection-text'));
    await control.getByRole('button', { name: 'Show practice slide Live' }).click();
    await output.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Next slide');
    let closed = output.waitForEvent('close');
    await stopOutput(control);
    await closed;
    let nextWindow = app.waitForEvent('window');
    await startOutput(control);
    let currentOutput = await nextWindow;
    await currentOutput.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Next slide');
    await control.getByLabel('Practice text').fill('x\n'.repeat(8) + 'x');
    await control.getByRole('button', { name: 'Show practice slide Live' }).click();
    await control.getByText(/no more than 8 lines/i).waitFor();
    assert.equal(await currentOutput.locator('.projection-text').textContent(), 'Next slide');
    await control.getByRole('button', { name: 'Blank output' }).click();
    closed = currentOutput.waitForEvent('close');
    await stopOutput(control);
    await closed;
    nextWindow = app.waitForEvent('window');
    await startOutput(control);
    currentOutput = await nextWindow;
    await currentOutput.locator('.projection-screen').waitFor({ state: 'attached' });
    assert.equal(await currentOutput.locator('.projection-text').count(), 0);
    await control.getByLabel('Practice text').fill('Disconnect test');
    await control.getByRole('button', { name: 'Show practice slide Live' }).click();
    await currentOutput.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Disconnect test');
    const displayId = await app.evaluate(({ screen }) => screen.getAllDisplays()[0].id);
    closed = currentOutput.waitForEvent('close');
    const hiddenWindow = app.waitForEvent('window');
    await app.evaluate(({ screen }, id) => {
      const display = screen.getAllDisplays().find((item) => item.id === id);
      if (!display) throw new Error('Test display not found');
      screen.emit('display-removed', {}, display);
    }, displayId);
    await closed;
    const hidden = await hiddenWindow;
    await hidden.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Disconnect test');
    await control.getByText(/projector disconnected.*continue without a screen/i).waitFor();
    assert.equal((await control.evaluate(() => window.presenter.getProjection())).status, 'live');
    const second = app.waitForEvent('window');
    await openControls(control);
    await control.getByRole('button', { name: 'Add projector' }).click();
    const add = control.getByRole('dialog', { name: 'Add projector' });
    await add.locator('input[name="start-output-screen"]').first().check();
    control.once('dialog', (dialog) => dialog.accept());
    await add.getByRole('button', { name: 'Add projector' }).click();
    const reopened = await second;
    await reopened.waitForFunction(() => document.querySelector('.projection-text')?.textContent === 'Disconnect test');
    const escapeClosed = reopened.waitForEvent('close');
    await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().includes('view=output'));
      if (!window) throw new Error('Output window not found');
      window.webContents.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: 'Escape' });
    });
    await escapeClosed;
    await control.getByText('Output closed with Escape.').waitFor();
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('migrates a local Bible pair and presents selected verses safely', async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-bible-test-'));
  const tamil = path.join(userData, 'tamil.db');
  const english = path.join(userData, 'english.db');
  const malayalam = path.join(userData, 'malayalam.db');
  const mismatch = path.join(userData, 'mismatch.db');
  const invalid = path.join(userData, 'invalid.db');
  let app;
  try {
    app = await electron.launch(options(userData));
    await app.evaluate((_, entries) => {
      const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
      for (const [file, title, names, first, second, long, mismatch] of entries) {
        const db = new DatabaseSync(file);
        try {
          db.exec('CREATE TABLE configuration (title TEXT, copyrights TEXT, booknames TEXT); CREATE TABLE words (bookNum INTEGER, chNum INTEGER, verseNum INTEGER, word TEXT)');
          db.prepare('INSERT INTO configuration VALUES (?, ?, ?)').run(title, 'Test fixture', names);
          const insert = db.prepare('INSERT INTO words VALUES (?, ?, ?, ?)');
          insert.run(1, 1, 1, first);
          insert.run(1, 1, 2, second);
          insert.run(1, 1, 3, long);
          if (!mismatch) insert.run(2, 2, 1, first);
        } finally { db.close(); }
      }
    }, [
      [tamil, 'Tamil test', "'புத்தகம் A','புத்தகம் B'", 'தமிழ் சோதனை ஒன்று', 'தமிழ் சோதனை இரண்டு', 'தமிழ் சோதனை '.repeat(110), false],
      [english, 'English test', '"Book A","Book B"', 'First English test', 'Second English test', 'English sample text '.repeat(110), false],
      [malayalam, 'Malayalam test', 'Malayalam A","Malayalam B', 'First Malayalam test', '', 'Malayalam sample '.repeat(110), false],
      [mismatch, 'Mismatched test', '"Other A","Other B"', 'First other test', 'Second other test', 'Other sample', true],
    ]);
    await fs.writeFile(invalid, 'not a database');
    await fs.writeFile(path.join(userData, 'bible-files.json'), JSON.stringify({ tamil, english }));
    let control = await app.firstWindow();
    await control.getByRole('heading', { name: 'Serve the LORD with gladness.' }).waitFor();
    await control.reload();
    await control.getByRole('button', { name: 'Open Bible' }).click();
    await control.getByRole('button', { name: 'Open Bible settings' }).click();
    assert.match(await control.getByLabel('Primary Bible').locator('option:checked').innerText(), /Tamil test/);
    assert.match(await control.getByLabel('Secondary Bible').locator('option:checked').innerText(), /English test/);
    await control.getByLabel(/I have verified/).check();
    await control.getByRole('button', { name: 'Save Bibles' }).click();
    await control.getByRole('button', { name: 'Select verse 1' }).waitFor();
    const config = JSON.parse(await fs.readFile(path.join(userData, 'bible-files.json'), 'utf8'));
    assert.equal(config.version, 2);
    assert.equal(config.entries.length, 2);

    await control.getByRole('button', { name: 'Select verse 2' }).click();
    assert.equal((await control.evaluate(() => window.presenter.getProjection())).pending.bible.reference.includes('1:2'), true);
    let output = await openOutput(app, control);
    await control.getByRole('button', { name: 'Select verse 1' }).click();
    await output.getByText(/First English test/).waitFor({ state: 'attached' });
    assert.equal(await output.locator('.projection-content').getAttribute('data-font'), 'baloo');
    assert.equal(await output.locator('.projection-content').getAttribute('data-shadow'), 'off');
    await openOutputSettings(control);
    await control.getByLabel('Output font').selectOption('noto');
    await control.getByLabel(/Subtle text shadow/).check();
    assert.equal(await output.locator('.projection-content').getAttribute('data-shadow'), 'off');
    assert.match((await control.evaluate(() => window.presenter.getProjection())).bible.reference, /Book A 1:1/);
    await control.getByRole('button', { name: 'Close output settings' }).click();
    assert.match(await output.locator('.projection-text').innerText(), /தமிழ் சோதனை ஒன்று/);
    assert.match(await output.locator('.projection-reference').innerText(), /Book A 1:1/);
    await control.getByRole('button', { name: 'Select verse 2' }).click();
    await output.getByText(/Second English test/).waitFor({ state: 'attached' });
    assert.equal(await output.locator('.projection-content').getAttribute('data-font'), 'noto');
    assert.equal(await output.locator('.projection-content').getAttribute('data-shadow'), 'on');
        await openOutputSettings(control);
    await control.getByLabel('Output font').selectOption('baloo-classic');
    assert.equal(await output.locator('.projection-content').getAttribute('data-font'), 'noto');
    await control.getByRole('button', { name: 'Close output settings' }).click();
    await control.getByRole('button', { name: 'Select verse 1' }).click();
    await output.getByText(/First English test/).waitFor({ state: 'attached' });
    assert.equal(await output.locator('.projection-content').getAttribute('data-font'), 'baloo-classic');
    const font = await output.locator('.projection-text').evaluate(async (element) => {
      const faces = await document.fonts.load('400 50px "Baloo Thambi Classic"', 'தமிழ்');
      return { family: getComputedStyle(element).fontFamily, faces: faces.map((face) => face.status) };
    });
    assert.match(font.family, /Baloo Thambi Classic/);
    assert.deepEqual(font.faces, ['loaded']);
    await control.reload();
    await control.getByRole('button', { name: 'Open Bible' }).click();
    await openOutputSettings(control);
    assert.equal(await control.getByLabel('Output font').inputValue(), 'baloo-classic');
    await control.getByRole('button', { name: 'Close output settings' }).click();
    await control.getByRole('button', { name: 'Select verse 2' }).click();
    await output.getByText(/Second English test/).waitFor({ state: 'attached' });
    const closed = output.waitForEvent('close');
    await stopOutput(control);
    await closed;
    await control.getByRole('button', { name: 'Select verse 1' }).click();
    const restarted = app.waitForEvent('window');
    await startOutput(control);
    output = await restarted;
    await output.getByText(/Second English test/).waitFor({ state: 'attached' });
    const secondLive = await output.locator('.projection-content').innerText();
    await control.getByLabel('Search books').fill('Book B');
    await control.locator('.book-list button').first().click();
    await control.getByRole('button', { name: 'Chapter 2' }).waitFor();
    assert.equal(await output.locator('.projection-content').innerText(), secondLive);
    await control.getByLabel('Search books').fill('');
    await control.locator('.book-list button').first().click();
    await control.getByRole('button', { name: 'Select verse 1' }).waitFor();

    await openOutputSettings(control);
    await control.getByLabel('Verse text').selectOption('primary');
    await control.getByLabel('Reference').selectOption('secondary');
    assert.equal(await output.locator('.projection-content').innerText(), secondLive);
    await control.getByRole('button', { name: 'Close output settings' }).click();
    await control.getByRole('switch', { name: 'Show secondary verses' }).click();
    assert.equal(await control.getByRole('button', { name: 'Present verse 1' }).getByText('First English test').count(), 0);
    await control.getByRole('button', { name: 'Select verse 1' }).click();
    await output.getByText('தமிழ் சோதனை ஒன்று').waitFor({ state: 'attached' });
    assert.doesNotMatch(await output.locator('.projection-text').innerText(), /English/);
    assert.equal(await output.locator('.projection-reference').innerText(), 'Book A 1:1');

    const importFile = async (file, language) => {
      await app.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }); }, file);
      await control.getByRole('button', { name: 'Close Bible settings' }).click();
      await navigate(control, 'Settings');
      await control.getByRole('tab', { name: 'Bible', exact: true }).click();
      await control.getByLabel('Bible language').selectOption(language);
      await control.getByRole('button', { name: 'Choose Bible file' }).click();
      if (file === invalid) { await control.getByRole('alert').waitFor(); return; }
      await control.getByText('Bible added.', { exact: true }).waitFor();
      await navigate(control, 'Bible');
      await control.getByRole('button', { name: 'Bible settings', exact: true }).click();
    };
    await control.getByRole('button', { name: 'Bible settings', exact: true }).click();
    await importFile(malayalam, 'malayalam');
    await control.getByLabel('Secondary Bible').selectOption({ label: 'malayalam · Malayalam test' });
    await control.getByLabel(/I have verified/).check();
    await control.getByRole('button', { name: 'Save Bibles' }).click();
    await control.getByText(/selected output uses previous Bibles/i).waitFor();
    assert.equal(await output.locator('.projection-reference').innerText(), 'Book A 1:1');
    await control.getByRole('button', { name: 'Select verse 1' }).click();
    await output.getByText('Malayalam A 1:1').waitFor({ state: 'attached' });

    await control.getByRole('switch', { name: 'Show secondary verses' }).click();
    await control.getByText('Not available in the secondary Bible').waitFor();
    await openOutputSettings(control);
    await control.getByLabel('Verse text').selectOption('both');
    await control.getByRole('button', { name: 'Close output settings' }).click();
    await control.getByRole('button', { name: 'Select verse 2' }).click();
    await control.getByText(/verse is unavailable in a selected output language/i).waitFor();
    assert.equal(await output.locator('.projection-reference').innerText(), 'Malayalam A 1:1');
        await openOutputSettings(control);
    await control.getByLabel('Verse text').selectOption('primary');
    await control.getByRole('button', { name: 'Close output settings' }).click();
    await control.getByRole('button', { name: 'Blank output' }).click();
    await control.getByRole('button', { name: 'Select verse 2' }).click();
    await output.getByText('Malayalam A 1:2').waitFor({ state: 'attached' });
    await openOutputSettings(control);
    await control.getByLabel('Verse text').selectOption('both');
    await control.getByLabel('Reference').selectOption('both');
    await control.getByRole('button', { name: 'Close output settings' }).click();
    await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().includes('view=output'));
      if (!window) throw new Error('Output window not found');
      window.setFullScreen(false);
      window.setSize(800, 600);
    });

    await control.getByRole('button', { name: 'Select verse 3' }).click();
    await output.getByText(/Malayalam sample/).waitFor({ state: 'attached' });
    await output.evaluate(() => document.fonts.ready);
    const dimensions = await output.locator('.projection-content').evaluate((element) => ({
      regions: [...element.querySelectorAll('.bible-region')].map((region) => {
        const text = region.querySelector('.bible-verse');
        return { width: text.scrollWidth, height: text.scrollHeight, availableWidth: region.clientWidth, availableHeight: region.clientHeight };
      }),
      referenceSize: parseFloat(getComputedStyle(element.querySelector('.projection-reference')).fontSize),
    }));
    assert.equal(dimensions.regions.length, 2);
    assert.ok(dimensions.regions.every((region) => region.width <= region.availableWidth && region.height <= region.availableHeight), JSON.stringify(dimensions));
    assert.ok(dimensions.referenceSize > 0);
    await control.getByText(/current slide is very small/i).waitFor();

    await control.getByRole('button', { name: 'Bible settings', exact: true }).click();
    await importFile(mismatch, 'english');
    await control.getByLabel('Secondary Bible').selectOption({ label: 'english · Mismatched test' });
    await control.getByLabel(/I have verified/).check();
    await control.getByRole('button', { name: 'Save Bibles' }).click();
    await control.getByText(/do not have matching verse references/i).waitFor();
    assert.match(await output.locator('.projection-text').innerText(), /Malayalam sample/);
    await importFile(invalid, 'english');
    await control.getByRole('alert').waitFor();
    await navigate(control, 'Bible');
    await control.getByRole('button', { name: 'Bible settings', exact: true }).click();
    await app.evaluate((_, file) => {
      const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
      const db = new DatabaseSync(file);
      try { db.prepare('UPDATE words SET word = ? WHERE bookNum = 1 AND chNum = 1 AND verseNum = 1').run('Updated Malayalam test'); }
      finally { db.close(); }
    }, malayalam);
    await control.getByRole('button', { name: 'Close Bible settings' }).click();
    await control.getByRole('button', { name: 'Bible settings', exact: true }).click();
    await control.getByLabel('Secondary Bible').selectOption({ label: 'malayalam · Malayalam test' });
    await control.getByLabel(/I have verified/).check();
    await control.getByRole('button', { name: 'Save Bibles' }).click();
    await control.getByRole('heading', { name: 'Bible settings' }).waitFor({ state: 'hidden' });
    await control.getByRole('button', { name: 'Present verse 1' }).getByText('Updated Malayalam test').waitFor();
    assert.match(await output.locator('.projection-text').innerText(), /Malayalam sample/);
    await control.getByRole('button', { name: 'Select verse 1' }).click();
    await output.getByText(/Updated Malayalam test/).waitFor({ state: 'attached' });
    await app.close();
    app = await electron.launch(options(userData));
    control = await app.firstWindow();
    await control.getByRole('button', { name: 'Open Bible' }).click();
    await control.getByRole('button', { name: 'Select verse 1' }).waitFor();
    await control.getByRole('button', { name: 'Bible settings', exact: true }).click();
    assert.match(await control.getByLabel('Secondary Bible').locator('option:checked').innerText(), /Malayalam test/);
    await app.close();
    const future = new Date(Date.now() + 10000);
    await fs.utimes(malayalam, future, future);
    app = await electron.launch(options(userData));
    control = await app.firstWindow();
    await control.getByRole('button', { name: 'Open Bible' }).click();
    await control.getByText(/Bible file changed/i).waitFor();
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('reviews shortcut replacement and clearing without changing Live output', async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-media-shortcut-review-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const control = await app.firstWindow();
    const output = await openOutput(app, control);
    await control.evaluate(() => window.presenter.showMedia('default-intro'));
    await output.locator('video.slide-media').waitFor({ state: 'attached' });
    const liveBefore = await control.evaluate(() => window.presenter.getProjection());
    await control.getByRole('button', { name: 'Navigation menu' }).click();
    await control.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Media', exact: true }).click();
    await control.locator('.media-gallery').getByRole('button', { name: /Outro · loop/ }).click();
    await control.getByRole('button', { name: 'Assign to Intro' }).click();
    let review = control.getByRole('status').filter({ hasText: 'Replace Intro:' });
    await review.getByRole('button', { name: 'Cancel' }).click();
    assert.equal((await control.evaluate(() => window.presenter.getMediaLibrary())).assignments.intro, 'service-intro-loop');

    await control.getByRole('button', { name: 'Assign to Intro' }).click();
    review = control.getByRole('status').filter({ hasText: 'Replace Intro:' });
    await review.getByRole('button', { name: 'Confirm replacement' }).click();
    await control.waitForFunction(async () => (await window.presenter.getMediaLibrary()).assignments.intro === 'default-outro-loop');
    await control.getByRole('button', { name: 'Clear Intro assignment' }).click();
    review = control.getByRole('status').filter({ hasText: 'Clear Intro?' });
    await review.getByRole('button', { name: 'Cancel' }).click();
    assert.equal((await control.evaluate(() => window.presenter.getMediaLibrary())).assignments.intro, 'default-outro-loop');

    await control.getByRole('button', { name: 'Clear Intro assignment' }).click();
    await control.evaluate(() => window.presenter.assignMedia('intro', 'default-intro', 'default-outro-loop'));
    review = control.getByRole('status').filter({ hasText: 'Clear Intro?' });
    await review.getByRole('button', { name: 'Confirm clear' }).click();
    await control.getByText(/shortcut changed since it was reviewed/i).waitFor();
    assert.equal((await control.evaluate(() => window.presenter.getMediaLibrary())).assignments.intro, 'default-intro');

    await control.getByRole('button', { name: 'Navigation menu' }).click();
    await control.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Home', exact: true }).click();
    await control.getByRole('button', { name: 'Navigation menu' }).click();
    await control.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Media', exact: true }).click();
    await control.getByRole('button', { name: 'Clear Intro assignment' }).click();
    review = control.getByRole('status').filter({ hasText: 'Clear Intro?' });
    await review.getByRole('button', { name: 'Confirm clear' }).click();
    await control.waitForFunction(async () => (await window.presenter.getMediaLibrary()).assignments.intro === null);
    const liveAfter = await control.evaluate(() => window.presenter.getProjection());
    assert.equal(liveAfter.status, 'live');
    assert.equal(liveAfter.media.id, liveBefore.media.id);
    assert.equal(liveAfter.playbackId, liveBefore.playbackId);
    assert.equal(await output.locator('video.slide-media').count(), 1);
    const stored = JSON.parse(await fs.readFile(path.join(userData, 'media-library.json'), 'utf8'));
    assert.equal(stored.version, 1);
    assert.equal(stored.assignments.intro, null);
    await app.close();
    app = await electron.launch(options(userData));
    const reopened = await app.firstWindow();
    assert.equal((await reopened.evaluate(() => window.presenter.getMediaLibrary())).assignments.intro, null);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('bundled shortcut videos and default background load in output', { timeout: 120000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-bundled-media-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const control = await app.firstWindow();
    const output = await openOutput(app, control);
    for (const id of ['service-intro-loop', 'service-prayer', 'service-offering', 'service-announcement',
      'service-testimonies', 'service-gods-word', 'service-communion', 'service-dedication',
      'service-wedding-banns', 'default-outro-loop', 'default-background-video']) {
      await control.evaluate((itemId) => window.presenter.showMedia(itemId), id);
      await output.waitForFunction((itemId) => {
        const video = document.querySelector('video.slide-media');
        return video && video.src.endsWith(`/${itemId}`) && video.readyState >= 2 && video.loop;
      }, id, { timeout: 15000 });
    }
    await control.evaluate(() => window.presenter.showMedia('default-background-image'));
    await output.waitForFunction(() => {
      const image = document.querySelector('img.slide-media');
      return image && image.src.endsWith('/default-background-image') && image.complete && image.naturalWidth > 0;
    }, null, { timeout: 15000 });
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
  }
});

test('media library persists assignments and safely presents images and video backgrounds', async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-media-test-'));
  const image = path.join(userData, 'notice.png');
  const invalid = path.join(userData, 'invalid.png');
  const tooLarge = path.join(userData, 'large.mp4');
  const hugeImage = path.join(userData, 'huge.png');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64');
  await fs.writeFile(image, png);
  await fs.writeFile(invalid, 'not a valid image');
  const hugePng = Buffer.from(png);
  hugePng.writeUInt32BE(20000, 16);
  await fs.writeFile(hugeImage, hugePng);
  const largeFile = await fs.open(tooLarge, 'w');
  await largeFile.truncate(500 * 1024 * 1024 + 1);
  await largeFile.close();
  let app;
  try {
    app = await electron.launch(options(userData));
    let control = await app.firstWindow();
    const ranges = await app.evaluate(async ({ net }) => {
      const partial = await net.fetch('presenter-media://asset/default-intro', { headers: { Range: 'bytes=10-19' } });
      const partialSize = (await partial.arrayBuffer()).byteLength;
      const invalid = await net.fetch('presenter-media://asset/default-intro', { headers: { Range: 'bytes=999999999-' } });
      return { status: partial.status, contentRange: partial.headers.get('content-range'), partialSize, invalid: invalid.status };
    });
    assert.equal(ranges.status, 206);
    assert.match(ranges.contentRange, /^bytes 10-19\/\d+$/);
    assert.equal(ranges.partialSize, 10);
    assert.equal(ranges.invalid, 416);
    let output = await openOutput(app, control);
    await shortcut(control, 'Intro');
    const video = output.locator('video.slide-media');
    await video.waitFor({ state: 'attached' });
    await output.waitForFunction(() => {
      const video = document.querySelector('video.slide-media');
      return video && video.readyState >= 2 && video.currentTime > 0;
    }, null, { timeout: 30000 });
    assert.equal(await video.evaluate((element) => element.muted), true);
    assert.equal(await video.evaluate((element) => element.loop), true);
    await video.evaluate((element) => { element.currentTime = element.duration - 0.1; });
    await output.waitForFunction(() => {
      const video = document.querySelector('video.slide-media');
      return video && !video.ended && video.currentTime < 5;
    }, null, { timeout: 30000 });
    assert.equal((await control.evaluate(() => window.presenter.getProjection())).status, 'live');
    await shortcut(control, 'Outro');
    await output.waitForFunction(() => {
      const video = document.querySelector('video.slide-media');
      return video && video.loop && video.currentTime > 0;
    }, null, { timeout: 30000 });
    await shortcut(control, 'Intro');
    await output.waitForFunction(() => {
      const video = document.querySelector('video.slide-media');
      return video && video.loop && !video.ended && video.currentTime > 0;
    }, null, { timeout: 30000 });
    let closed = output.waitForEvent('close');
    await stopOutput(control);
    await closed;
    let nextOutput = app.waitForEvent('window');
    await startOutput(control);
    output = await nextOutput;
    await output.locator('video.slide-media').waitFor({ state: 'attached' });
    assert.equal((await control.evaluate(() => window.presenter.getProjection())).media.id, 'service-intro-loop');
    await control.getByRole('button', { name: 'Blank output' }).click();
    await output.waitForFunction(() => !document.querySelector('.slide-media'));
    closed = output.waitForEvent('close');
    await stopOutput(control);
    await closed;
    nextOutput = app.waitForEvent('window');
    await startOutput(control);
    output = await nextOutput;
    await output.locator('.projection-screen').waitFor({ state: 'attached' });
    assert.equal(await output.locator('.slide-media').count(), 0);

    await control.getByRole('button', { name: 'Navigation menu' }).click();
    await control.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Media', exact: true }).click();
    await control.getByText('0 / 50 local files').waitFor();
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialog = () => new Promise((resolve) => { globalThis.finishMediaDialog = resolve; });
    });
    await control.getByRole('button', { name: 'Add media' }).click();
        await shortcut(control, 'Intro');
    await output.locator('video.slide-media').waitFor({ state: 'attached' });
    await control.getByRole('button', { name: 'Blank output' }).click();
    await output.waitForFunction(() => !document.querySelector('.slide-media'));
    await app.evaluate(() => globalThis.finishMediaDialog({ canceled: true, filePaths: [] }));
    const chooseFile = async (file) => {
      await app.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }); }, file);
    };
    await chooseFile(invalid);
    await control.getByRole('button', { name: 'Add media' }).click();
    await control.getByText(/contents do not match/i).waitFor();
    await chooseFile(tooLarge);
    await control.getByRole('button', { name: 'Add media' }).click();
    await control.getByText(/Media must be a file between 12 bytes and 500 MB/).waitFor();
    await chooseFile(hugeImage);
    await control.getByRole('button', { name: 'Add media' }).click();
    await control.getByText(/Image dimensions are missing or exceed/).waitFor();
    await chooseFile(image);
    await control.getByRole('button', { name: 'Add media' }).click();
    await control.getByText('1 / 50 local files').waitFor();
    await control.getByRole('button', { name: /notice.png/ }).click();
    await control.getByLabel('Assign shortcut').selectOption('prayer');
    await control.getByRole('button', { name: 'Assign to Prayer' }).click();
    await control.getByRole('status').filter({ hasText: 'Replace Prayer:' }).getByRole('button', { name: 'Confirm replacement' }).click();
    await control.getByRole('button', { name: 'Use as slide background' }).click();
    await shortcut(control, 'Prayer');
    const projectedImage = output.locator('img.slide-media');
    await projectedImage.waitFor({ state: 'attached' });
    await output.waitForFunction(() => {
      const image = document.querySelector('img.slide-media');
      return image && image.complete && image.naturalWidth > 0;
    });
    await control.getByRole('button', { name: 'Delete media' }).click();
    await control.getByRole('button', { name: 'Delete permanently' }).click();
    await control.getByText(/This media is in the current or restored output/i).waitFor();
    assert.equal((await control.evaluate(() => window.presenter.getMediaLibrary())).items.filter((item) => !item.bundled).length, 1);

    await control.getByRole('button', { name: 'Navigation menu' }).click();
    await control.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Settings', exact: true }).click();
    await output.emulateMedia({ reducedMotion: 'no-preference' });
    await control.getByLabel('Logo style').selectOption('animated-red');
    await control.waitForFunction(async () => (await window.presenter.getMediaLibrary()).logo.style === 'animated-red');
    await control.getByLabel('Also overlay standalone images and videos').click();
    await output.waitForFunction(() => {
      const logo = document.querySelector('.slide-logo');
      return logo && logo.getAttribute('src').includes('animated-red') && logo.complete && logo.naturalWidth > 0;
    });
    const animatedWidth = await output.locator('.slide-logo').evaluate((element) => element.getBoundingClientRect().width);
    const outputWidth = await output.locator('.slide-logo').evaluate((element) => element.parentElement.getBoundingClientRect().width);
    assert.ok(Math.abs(animatedWidth / outputWidth - 0.1) < 0.001, 'The logo should occupy 10% of output width.');
    await assertLogoLoops(output);
    await control.getByLabel('Logo style').selectOption('static-white');
    await control.waitForFunction(async () => (await window.presenter.getMediaLibrary()).logo.style === 'static-white');
    await output.locator('.slide-logo.white').waitFor({ state: 'attached' });
    const staticWidth = await output.locator('.slide-logo').evaluate((element) => element.getBoundingClientRect().width);
    assert.ok(Math.abs(animatedWidth - staticWidth) < 1, 'Static and animated logos should have the same size.');
    await control.getByLabel('Logo style').selectOption('animated-white');
    await output.waitForFunction(() => document.querySelector('.slide-logo')?.getAttribute('src')?.includes('animated-white-loop'));
    await assertLogoLoops(output);
    await control.getByLabel('Logo style').selectOption('static-white');
    await control.waitForFunction(async () => (await window.presenter.getMediaLibrary()).logo.style === 'static-white');
    await control.getByLabel('Play audio from standalone videos').click();
    await control.waitForFunction(async () => (await window.presenter.getMediaLibrary()).audio);
    await navigate(control, 'Media');
    await shortcut(control, 'Intro');
    await output.waitForFunction(() => {
      const video = document.querySelector('video.slide-media');
      return video && !video.muted && video.readyState >= 2;
    }, null, { timeout: 30000 });

    await control.getByRole('button', { name: 'Navigation menu' }).click();
    await control.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Media', exact: true }).click();
    await control.getByLabel('Background for next Bible slide').selectOption('default-intro');
    await control.getByRole('button', { name: 'Navigation menu' }).click();
    await control.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Bible', exact: true }).click();
    await control.getByRole('button', { name: 'Select verse 1', exact: true }).click();
    await output.waitForFunction(() => {
      const video = document.querySelector('video.slide-media');
      return video && video.loop && video.muted && video.currentTime > 0;
    }, null, { timeout: 30000 });
    await output.evaluate(() => { window.savedBackground = document.querySelector('video.slide-media'); });
    await control.getByRole('button', { name: 'Select verse 2', exact: true }).click();
    assert.equal(await output.evaluate(() => window.savedBackground === document.querySelector('video.slide-media')), true);
    closed = output.waitForEvent('close');
        await stopOutput(control);
    await closed;
    nextOutput = app.waitForEvent('window');
    await startOutput(control);
    output = await nextOutput;
    await output.waitForFunction(() => document.querySelector('video.slide-media')?.loop &&
      document.querySelector('.projection-reference')?.textContent.includes('1:2'), null, { timeout: 30000 });
    await control.getByRole('button', { name: 'Navigation menu' }).click();
    await control.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Media', exact: true }).click();
    await control.getByLabel('Background for next Bible slide').selectOption('solid-cream');
    await control.waitForFunction(async () => (await window.presenter.getMediaLibrary()).backgroundId === 'solid-cream');
    assert.equal(await output.locator('video.slide-media').count(), 1);
    await control.getByRole('button', { name: 'Navigation menu' }).click();
    await control.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Bible', exact: true }).click();
    await control.getByRole('button', { name: 'Select verse 1', exact: true }).click();
    await output.waitForFunction(() => document.querySelector('.projection-screen')?.dataset.background === 'cream');
    assert.equal(await output.locator('video.slide-media').count(), 0);
    await control.getByRole('button', { name: 'Navigation menu' }).click();
    await control.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Media', exact: true }).click();
    await control.getByLabel('Background for next Bible slide').selectOption('default-intro');
    await control.getByRole('button', { name: /notice.png/ }).click();
    await control.getByRole('button', { name: 'Delete media' }).click();
    await control.getByRole('button', { name: 'Delete permanently' }).click();
    await control.getByText('0 / 50 local files').waitFor();
    assert.equal((await control.evaluate(() => window.presenter.getMediaLibrary())).assignments.prayer, null);
    const defaultVideo = await app.evaluate(({ app }) => {
      const path = process.getBuiltinModule('node:path');
      return app.isPackaged ? path.join(process.resourcesPath, 'media', 'intro.mp4')
        : path.join(app.getAppPath(), 'resources', 'media', 'intro.mp4');
    });
    await chooseFile(defaultVideo);
    await control.getByRole('button', { name: 'Add media' }).click();
    await control.getByText('1 / 50 local files').waitFor();
    await control.getByRole('button', { name: /intro.mp4/ }).click();
    await control.waitForFunction(() => {
      const video = document.querySelector('.selected-media-preview video');
      return video && video.readyState >= 2;
    }, null, { timeout: 30000 });
    await control.getByRole('button', { name: 'Show media' }).click();
    await output.waitForFunction(() => document.querySelector('video.slide-media')?.loop, null, { timeout: 30000 });
    await control.getByRole('button', { name: 'Blank output' }).click();
    await control.getByRole('button', { name: 'Delete media' }).click();
    await control.getByRole('button', { name: 'Delete permanently' }).click();
    await control.getByText('0 / 50 local files').waitFor();
    await app.close();
    app = await electron.launch(options(userData));
    control = await app.firstWindow();
    await control.getByRole('heading', { name: 'Serve the LORD with gladness.' }).waitFor();
    const saved = await control.evaluate(() => window.presenter.getMediaLibrary());
    assert.equal(saved.backgroundId, 'default-intro');
    assert.equal(saved.logo.style, 'static-white');
    assert.equal(saved.logo.onMedia, true);
    assert.equal(saved.audio, true);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('imported video loops on Live while bundled ending stays one-shot', async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-media-live-loop-'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const control = await app.firstWindow();
    const source = await app.evaluate(({ app }) => {
      const path = process.getBuiltinModule('node:path');
      return app.isPackaged ? path.join(process.resourcesPath, 'media', 'intro.mp4')
        : path.join(app.getAppPath(), 'resources', 'media', 'intro.mp4');
    });
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, source);
    const library = await control.evaluate(() => window.presenter.importMedia());
    const imported = library.items.find((item) => !item.bundled);
    assert.ok(imported);
    const output = await openOutput(app, control);
    await control.evaluate((id) => window.presenter.showMedia(id), imported.id);
    await output.waitForFunction(() => {
      const video = document.querySelector('video.slide-media');
      return video && video.loop && video.readyState >= 2;
    }, null, { timeout: 30000 });
    await control.evaluate(() => window.presenter.showMedia('default-outro-ending'));
    await output.waitForFunction(() => {
      const video = document.querySelector('video.slide-media');
      return video && video.src.includes('default-outro-ending') && !video.loop && video.readyState >= 2;
    }, null, { timeout: 30000 });
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('existing local videos loop without changing bundled defaults', async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-media-legacy-loop-'));
  const id = '12345678-1234-4123-8123-123456789abc';
  let app;
  try {
    await fs.writeFile(path.join(userData, 'media-library.json'), JSON.stringify({
      version: 1, items: [{ id, name: 'Legacy fixture', type: 'video', extension: 'mp4', loop: false, bundled: false }],
      assignments: { intro: 'default-intro', prayer: null, announcement: null, communion: null,
        monthlyPromise: null, yearlyPromise: null, specialNotice: null, outro: 'default-outro-loop' },
      backgroundId: null, logo: { style: 'none', position: 'top-right', onMedia: false }, audio: false,
    }));
    app = await electron.launch(options(userData));
    const control = await app.firstWindow();
    const library = await control.evaluate(() => window.presenter.getMediaLibrary());
    assert.equal(library.items.find((item) => item.id === id).loop, true);
    assert.equal(library.items.find((item) => item.id === 'default-intro').loop, false);
    assert.equal(library.items.find((item) => item.id === 'default-outro-loop').loop, true);
    assert.equal(library.items.find((item) => item.id === 'default-outro-ending').loop, false);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('branch key is encrypted locally and can be removed', { skip: process.platform !== 'win32' }, async (t) => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-branch-key-'));
  const fixture = `bph1.${'A'.repeat(22)}.${'B'.repeat(43)}`;
  let app;
  try {
    app = await electron.launch(options(userData));
    const control = await app.firstWindow();
    await control.getByRole('heading', { name: 'Serve the LORD with gladness.' }).waitFor();
    assert.equal(await control.evaluate(() => window.presenter.branchKeyConfigured()), false);
    if (!await app.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable())) {
      t.diagnostic('Windows secure storage unavailable; verified that saving is rejected.');
      await assert.rejects(control.evaluate((key) => window.presenter.saveBranchKey(key), fixture), /secure storage/i);
      assert.equal(await control.evaluate(() => window.presenter.branchKeyConfigured()), false);
      return;
    }
    t.diagnostic('Windows secure storage available; verifying encrypted persistence and removal.');
    assert.equal(await control.evaluate((key) => window.presenter.saveBranchKey(key), fixture), true);
    const encrypted = await fs.readFile(path.join(userData, 'connection', 'branch-key.bin'));
    assert.equal(encrypted.includes(Buffer.from(fixture)), false);
    await app.close();
    app = await electron.launch(options(userData));
    const reopened = await app.firstWindow();
    assert.equal(await reopened.evaluate(() => window.presenter.branchKeyConfigured()), true);
    assert.equal(await reopened.evaluate(() => window.presenter.removeBranchKey()), false);
    assert.equal(await reopened.evaluate(() => window.presenter.branchKeyConfigured()), false);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});

test('media gallery enforces its 50 local file limit and validates IDs', async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-media-limit-'));
  const image = path.join(userData, 'test.png');
  await fs.writeFile(image, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64'));
  let app;
  try {
    app = await electron.launch(options(userData));
    const control = await app.firstWindow();
    await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); }, image);
    const result = await control.evaluate(async () => {
      for (let i = 0; i < 50; i++) await window.presenter.importMedia();
      try { await window.presenter.importMedia(); return 'not rejected'; } catch (error) { return String(error); }
    });
    assert.match(result, /gallery is full/i);
    const library = await control.evaluate(() => window.presenter.getMediaLibrary());
    assert.equal(library.items.filter((item) => !item.bundled).length, 50);
    await assert.rejects(control.evaluate(() => window.presenter.setMediaBackground('../outside')), /no longer in the library/i);
    await control.evaluate((id) => window.presenter.removeMedia(id), library.items.find((item) => !item.bundled).id);
    await control.evaluate(() => window.presenter.importMedia());
    await control.getByRole('button', { name: 'Navigation menu' }).click();
    await control.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Media', exact: true }).click();
    await control.getByText('50 / 50 local files').waitFor();
    assert.equal(await control.getByRole('button', { name: 'Add media' }).isDisabled(), true);
    const savedLibrary = await control.evaluate(() => window.presenter.getMediaLibrary());
    const local = savedLibrary.items.find((item) => !item.bundled);
    await app.close();
    const managedFile = path.join(userData, 'media', `${local.id}.png`);
    await fs.rename(managedFile, `${managedFile}.deleting`);
    app = await electron.launch(options(userData));
    const reopened = await app.firstWindow();
    await reopened.getByRole('heading', { name: 'Serve the LORD with gladness.' }).waitFor();
    await fs.access(managedFile);
    await assert.rejects(fs.access(`${managedFile}.deleting`), { code: 'ENOENT' });
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});
