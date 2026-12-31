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
async function openPhone(app, url, partition) {
  const created = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow }, options) => {
    const window = new BrowserWindow({ show: false, webPreferences: { partition: options.partition, backgroundThrottling: false } });
    void window.loadURL(options.url);
  }, { url, partition });
  const page = await created;
  await page.waitForLoadState('domcontentloaded');
  return page;
}
async function request(phone, name, code, codeField) {
  await phone.locator('#device-name').fill(name);
  await phone.locator(codeField).fill(code);
  await phone.locator('#connect').click();
  await phone.locator('#waiting').waitFor({ state: 'visible' });
}
async function status(page) { return page.evaluate(() => window.presenter.getChatStatus()); }

test('separate Chat and Remote approvals, private groups and remembered access', { timeout: 120000 }, async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-chat-test-'));
  let app;
  const options = { args: [path.join(__dirname, '..'), `--user-data-dir=${userData}`], env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } };
  try {
    app = await electron.launch(options);
    let page = await app.firstWindow();
    await page.getByRole('heading', { name: 'Serve the LORD with gladness.' }).waitFor();
    await page.evaluate(() => window.presenter.saveRemoteCode('fictional-remote-code'));
    await assert.rejects(page.evaluate(() => window.presenter.saveChatCode('fictional-remote-code')), /different/i);
    await page.evaluate(() => window.presenter.saveChatCode('fictional-chat-code'));
    await assert.rejects(page.evaluate(() => window.presenter.saveRemoteCode('fictional-chat-code')), /different/i);
    const stored = await fs.readFile(path.join(userData, 'chat-access', 'access.bin'));
    assert.equal(stored.includes(Buffer.from('fictional-chat-code')), false);
    await page.evaluate(() => window.presenter.startChat('127.0.0.1'));
    await page.evaluate(() => window.presenter.startRemote('127.0.0.1'));
    const denied = await fetch('http://127.0.0.1:47836/remote/api/present', { method: 'POST',
      headers: { origin: 'http://127.0.0.1:47836', 'content-type': 'application/json' }, body: '{}' });
    assert.equal(denied.status, 403);
    const first = await openPhone(app, 'http://127.0.0.1:47837/chat', 'persist:chat-phone-one');
    await first.locator('#device-name').fill('Alice');
    await first.locator('#chat-code').fill('incorrect');
    await first.locator('#connect').click();
    await first.getByText('Incorrect chat code.').waitFor();
    await request(first, 'Alice', 'fictional-chat-code', '#chat-code');
    await until(async () => (await status(page)).pending.find((item) => item.name === 'Alice'), 'Alice request missing');
    await page.locator('.qb-handle').click();
    await page.getByRole('button', { name: /Access requests/ }).click();
    await page.getByRole('heading', { name: 'User Management' }).waitFor();
    await page.getByRole('button', { name: 'Approve Chat' }).click();
    const alice = await until(async () => (await status(page)).devices.find((item) => item.name === 'Alice' && item.active), 'Alice approval missing');
    await page.setViewportSize({ width: 1224, height: 728 });
    const management = page.getByRole('region', { name: 'User Management' });
    await management.evaluate((node) => { node.scrollTop = 0; });
    const initial = await management.evaluate((node) => ({ height: node.clientHeight, content: node.scrollHeight, top: node.scrollTop }));
    assert.ok(initial.content > initial.height, 'User Management must overflow at the reported screen size');
    assert.equal(initial.top, 0);
    await management.hover({ position: { x: 20, y: 120 } });
    await page.mouse.wheel(0, 900);
    await until(() => management.evaluate((node) => node.scrollTop > 0), 'Mouse wheel did not scroll User Management');
    const groupVisible = await page.getByLabel('Group name').evaluate((node) => {
      const bounds = node.getBoundingClientRect();
      const parent = node.closest('.chat-management').getBoundingClientRect();
      return bounds.top >= parent.top && bounds.bottom <= parent.bottom;
    });
    assert.equal(groupVisible, true, 'Group creation must be visible after scrolling');
    await management.evaluate((node) => { node.scrollTop = 0; });
    await management.focus();
    await page.keyboard.press('PageDown');
    await until(() => management.evaluate((node) => node.scrollTop > 0), 'Keyboard did not scroll User Management');
    const cookie = (await app.evaluate(({ session }) => session.fromPartition('persist:chat-phone-one').cookies.get({ name: 'presenter_chat' })))[0];
    assert.ok(cookie);
    const chatOnly = await fetch('http://127.0.0.1:47836/remote/api/present', { method: 'POST',
      headers: { origin: 'http://127.0.0.1:47836', 'content-type': 'application/json', cookie: `presenter_chat=${cookie.value}` }, body: '{}' });
    assert.equal(chatOnly.status, 403);
    await page.getByLabel('Group name').fill('Audio');
    await page.getByLabel('First member').selectOption(alice.id);
    await page.getByRole('button', { name: 'Create group' }).click();
    const audio = await until(async () => (await status(page)).groups.find((item) => item.name === 'Audio'), 'Audio group missing');
    await page.getByRole('button', { name: /^Chats/ }).click();
    await page.locator('.chat-list-item').filter({ hasText: 'Audio' }).click();
    const chatWindow = page.getByRole('region', { name: 'Audio chat' });
    await chatWindow.getByLabel('Message Audio').fill('Earlier private message');
    await chatWindow.getByRole('button', { name: 'Send' }).click();
    await first.locator('.group').filter({ hasText: 'Audio' }).click();
    await first.locator('#messages').getByText('Earlier private message').waitFor();

    const second = await openPhone(app, 'http://127.0.0.1:47837/chat', 'persist:chat-phone-two');
    await request(second, 'Bob', 'fictional-chat-code', '#chat-code');
    const bobRequest = await until(async () => (await status(page)).pending.find((item) => item.name === 'Bob'), 'Bob request missing');
    await page.evaluate((id) => window.presenter.approveChatRequest(id), bobRequest.id);
    const bob = (await status(page)).devices.find((item) => item.name === 'Bob');
    await page.evaluate((id) => window.presenter.createChatGroup('Pastor', id), bob.id);
    await page.evaluate(({ group, device }) => window.presenter.changeChatMember(group, device, true), { group: audio.id, device: bob.id });
    await second.locator('.group').filter({ hasText: 'Audio' }).click();
    assert.equal(await second.locator('#messages').getByText('Earlier private message').count(), 0);
    await page.evaluate((id) => window.presenter.sendChat(id, 'After Bob joined'), audio.id);
    await second.locator('#messages').getByText('After Bob joined').waitFor();
    assert.equal(await first.locator('.group').filter({ hasText: 'Pastor' }).count(), 0);
    await second.locator('#text').fill('Bob replies');
    await second.getByRole('button', { name: 'Send', exact: true }).click();
    await first.locator('#messages').getByText('Bob replies').waitFor();

    const unread = async () => Number(/(\d+) unread/.exec(await page.locator('.chat-icon').getAttribute('aria-label'))?.[1] ?? 0);
    const before = await unread();
    await second.locator('#back').click();
    await second.locator('.group').filter({ hasText: 'Pastor' }).click();
    await second.locator('#text').fill('Unread message');
    await second.getByRole('button', { name: 'Send', exact: true }).click();
    await until(async () => await unread() === before + 1, 'Unread count did not rise');
    assert.equal(await page.locator('.chat-icon b').textContent(), String(before + 1));
    if (process.env.CHAT_SHOT) await page.screenshot({ path: process.env.CHAT_SHOT, scale: 'css' });
    await page.locator('.chat-icon').click();
    await page.locator('.chat-list-item').filter({ hasText: 'Pastor' }).click();
    await until(async () => await unread() <= before, 'Opening the group did not clear its unread count');
    await page.getByRole('button', { name: 'Minimize Pastor' }).click();
    await second.locator('#back').click();
    await second.locator('.group').filter({ hasText: 'Audio' }).click();

    const remote = await openPhone(app, 'http://127.0.0.1:47836/remote', 'persist:chat-phone-one');
    await request(remote, 'Alice Remote', 'fictional-remote-code', '#remote-code');
    const remoteRequest = await until(async () => (await page.evaluate(() => window.presenter.getRemoteStatus())).pending[0], 'Remote request missing');
    await page.evaluate((id) => window.presenter.approveRemoteRequest(id, 'view'), remoteRequest.id);
    await remote.locator('#link-chat').waitFor({ state: 'visible' });
    await remote.locator('#link-chat').click();
    await remote.getByText('Remote and Chat are linked on this browser.').waitFor();
    assert.ok((await status(page)).devices.find((item) => item.id === alice.id).remoteId);

    await page.evaluate(() => window.presenter.stopChat());
    assert.equal((await page.evaluate(() => window.presenter.getRemoteStatus())).running, true);
    assert.ok((await status(page)).groups.find((item) => item.id === audio.id).messages.length);
    await page.evaluate(() => window.presenter.startChat('127.0.0.1'));
    await page.evaluate((id) => window.presenter.revokeChatDevice(id), bob.id);
    await until(async () => (await status(page)).devices.find((item) => item.id === bob.id)?.active === false, 'Bob was not revoked');
    await second.locator('#pairing').waitFor({ state: 'visible' });
    await page.locator('.qb-handle').click();
    await page.getByRole('button', { name: /OBS disconnected/ }).click();
    await page.getByRole('heading', { name: 'Connect to OBS Studio' }).waitFor();
    await page.getByRole('button', { name: 'Close OBS connection' }).click();
    await page.getByRole('button', { name: 'Bethel Presenter · Home' }).click();
    await page.getByRole('heading', { name: 'Serve the LORD with gladness.' }).waitFor();
    await app.close(); app = null;

    app = await electron.launch(options);
    page = await app.firstWindow();
    const restarted = await status(page);
    assert.equal(restarted.running, false);
    assert.equal(restarted.groups.find((item) => item.id === audio.id).messages.length, 0);
    assert.equal(restarted.devices.find((item) => item.id === alice.id).active, true);
    await page.evaluate(() => window.presenter.startChat('127.0.0.1'));
    const remembered = await openPhone(app, 'http://127.0.0.1:47837/chat', 'persist:chat-phone-one');
    await remembered.locator('.group').filter({ hasText: 'Audio' }).waitFor();
    assert.equal(await remembered.getByText('Earlier private message').count(), 0);
    await assert.rejects(page.evaluate((id) => window.presenter.removeInactiveChatDevice(id), bob.id), /groups/i);
    const pastor = restarted.groups.find((item) => item.name === 'Pastor');
    await page.evaluate((id) => window.presenter.deleteChatGroup(id), pastor.id);
    await page.evaluate(({ group, device }) => window.presenter.changeChatMember(group, device, false), { group: audio.id, device: bob.id });
    await page.evaluate((id) => window.presenter.removeInactiveChatDevice(id), bob.id);
    assert.equal((await status(page)).devices.some((item) => item.id === bob.id), false);
    const results = await page.evaluate(() => Promise.allSettled([
      window.presenter.saveChatCode('fictional-same-new-code'),
      window.presenter.saveRemoteCode('fictional-same-new-code'),
    ]));
    assert.equal(results.filter((item) => item.status === 'fulfilled').length, 1);
    assert.equal(results.filter((item) => item.status === 'rejected').length, 1);
  } finally {
    if (app) await app.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
});
