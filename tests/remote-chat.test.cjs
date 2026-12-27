'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadModules } = require('./stub-electron.cjs');

const origin = 'http://127.0.0.1:47836';

test('approved phones and the PC share one chat; others cannot read or send', { timeout: 30_000 }, async (t) => {
  const main = loadModules(t, ['remoteAccess', 'remoteService', 'remoteChat']);
  let changes = 0;
  main.onChatChange(() => { changes += 1; });
  await main.saveRemoteCode('fictional-chat-code');
  const start = () => main.startRemote('127.0.0.1', () => ({ status: 'stopped' }), () => [], async () => 'unknown', async () => null, () => {});
  await start();
  t.after(() => main.stopRemote());
  const post = (path, value, cookie, from = origin) => fetch(`${origin}${path}`, { method: 'POST',
    headers: { Origin: from, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(value) });
  const read = async (cookie, session = '', after = 0) => {
    const response = await fetch(`${origin}/remote/api/chat?session=${session}&after=${after}`, { headers: cookie ? { Cookie: cookie } : {} });
    return { status: response.status, ...await response.json() };
  };
  async function phone(name, role) {
    const response = await post('/remote/api/connect', { name, code: 'fictional-chat-code' });
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const { pending } = await main.remoteStatus();
    assert.equal((await read(cookie)).status, 403);
    assert.equal((await post('/remote/api/chat', { text: 'Too early' }, cookie)).status, 403);
    if (role) await main.approveRequest(pending[0].id, role);
    return { cookie, id: pending[0].id };
  }
  const anna = await phone('Anna phone', 'control');
  const ben = await phone('Ben phone', 'view');
  assert.equal((await read(null)).status, 403);
  assert.equal(main.chatState(true).messages.length, 0);

  assert.equal((await post('/remote/api/chat', { text: '  Next   slide\nplease ' }, anna.cookie)).status, 200);
  main.sendFromPresenter('சரி, ready');
  const first = await read(anna.cookie);
  assert.deepEqual(first.messages.map(({ name, text, mine }) => [name, text, mine]), [['Anna phone', 'Next slide please', true], ['Presenter', 'சரி, ready', false]]);
  assert.equal(JSON.stringify(first).includes(anna.id), false);
  assert.deepEqual((await read(ben.cookie)).messages.map((item) => item.mine), [false, false]);
  assert.deepEqual((await read(anna.cookie, first.session, 1)).messages.map((item) => item.text), ['சரி, ready']);
  assert.deepEqual(main.chatState(true).online, ['Anna phone', 'Ben phone']);
  assert.ok(changes >= 4);

  assert.equal((await post('/remote/api/chat', { text: 'Wrong origin' }, anna.cookie, 'http://example.invalid')).status, 403);
  for (const value of [{ text: '   ' }, { text: 'x'.repeat(501) }, { text: 5 }, { text: 'a', extra: 1 }, [], { text: 'bad\u0007' }]) {
    assert.equal((await post('/remote/api/chat', value, anna.cookie)).status, 400);
  }
  assert.equal((await post('/remote/api/chat', { text: 'அ'.repeat(500) }, anna.cookie)).status, 200);
  assert.throws(() => main.sendFromPresenter(' '), /Type a message/);
  const statuses = await Promise.all(Array.from({ length: 12 }, () => post('/remote/api/chat', { text: 'Flood' }, ben.cookie).then((response) => response.status)));
  assert.deepEqual([statuses.filter((status) => status === 200).length, statuses.filter((status) => status === 429).length], [8, 4]);

  await main.revokeRemoteDevice(ben.id);
  assert.equal((await read(ben.cookie)).status, 403);
  assert.equal((await post('/remote/api/chat', { text: 'After revoke' }, ben.cookie)).status, 403);

  for (let index = 0; index < 210; index += 1) main.sendFromPresenter(`Message ${index}`);
  assert.equal(main.chatState(true).messages.length, 200);
  main.clearChat();
  main.sendFromPresenter('Fresh start');
  const cleared = await read(anna.cookie, first.session, 150);
  assert.notEqual(cleared.session, first.session);
  assert.deepEqual(cleared.messages.map((item) => item.text), ['Fresh start']);

  await main.stopRemote();
  assert.deepEqual([main.chatState(false).online, main.chatState(false).messages.length], [[], 1]);
  await start();
  assert.equal((await read(anna.cookie)).messages.length, 1);
});
