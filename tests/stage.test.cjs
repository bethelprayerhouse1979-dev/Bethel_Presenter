'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadModules } = require('./stub-electron.cjs');

const origin = 'http://127.0.0.1:47836';
const slides = [{ label: 'Verse 1', text: 'Fictional first line\nSecond line' }, { label: 'Chorus', text: '\n  Chorus opening \nChorus ending' }];
const stopped = { status: 'stopped', text: null, bible: null, song: null, media: null };
const song = (index) => ({ ...stopped, status: 'live', text: slides[index].text, song: { title: 'Fictional song', slides, index } });
const options = { output: 'link', next: 'stanza', mode: 'down', minutes: 30 };

test('stage content follows Live and shows the next stanza or its first line', () => {
  const { stageDisplay, stageTimerText, stageView } = require('../dist-electron/shared/stage.js');
  const timer = { mode: 'down', seconds: 90, startedAt: null, elapsed: 0 };
  const state = { enabled: true, output: 'link', displayId: null, next: 'stanza', message: 'Hello', timer, notice: null };
  assert.deepEqual(stageView(state, song(0)).next, { kind: 'stanza', label: 'Chorus', text: slides[1].text });
  assert.deepEqual(stageView({ ...state, next: 'line' }, song(0)).next, { kind: 'line', label: 'Chorus', text: 'Chorus opening' });
  assert.deepEqual(stageView(state, song(1)).next, { kind: 'line', label: 'End', text: '' });
  const verse = stageView(state, { ...stopped, status: 'live', bible: { text: 'Fictional verse', reference: 'Example 1:1' } });
  assert.deepEqual([verse.text, verse.reference, verse.next], ['Fictional verse', 'Example 1:1', null]);
  assert.equal(stageView(state, { ...song(0), status: 'blank' }).text, null);
  const off = stageView({ ...state, enabled: false }, song(0));
  assert.deepEqual([off.text, off.next, off.message], [null, null, '']);

  assert.equal(stageTimerText(timer, 0), '1:30');
  assert.equal(stageTimerText({ ...timer, startedAt: 1000 }, 31_500), '1:00');
  assert.equal(stageTimerText({ ...timer, startedAt: 0 }, 90_000), '0:00');
  assert.equal(stageTimerText({ ...timer, startedAt: 0 }, 155_000), '-1:05');
  assert.equal(stageTimerText({ ...timer, mode: 'up', startedAt: 0, elapsed: 3_600_000 }, 65_900), '1:01:05');
  const displays = [{ id: 5 }, { id: 1 }, { id: 9 }];
  assert.deepEqual(['link', 'second', 'third'].map((output) => stageDisplay(displays, 1, output)?.id ?? null), [null, 5, 9]);
  assert.equal(stageDisplay([{ id: 1 }, { id: 5 }], 1, 'third'), null);
});

test('stage link needs approval, updates at once and stops when access is removed', { timeout: 30_000 }, async (t) => {
  const main = loadModules(t, ['remoteAccess', 'remoteService', 'stage']);
  let projection = song(0);
  main.initializeStage(() => projection, () => {});
  await main.saveRemoteCode('fictional-stage-code');
  await main.startRemote('127.0.0.1', () => projection, () => [], async () => 'unknown', async () => null, () => {});
  t.after(() => main.stopRemote());
  const page = await fetch(`${origin}/stageview`);
  assert.deepEqual([page.status, (await fetch(`${origin}/stageview/stage.js`)).status, (await fetch(`${origin}/stageview/`)).url], [200, 200, `${origin}/stageview`]);
  assert.equal((await fetch(`${origin}/remote/api/stage?known=`)).status, 403);

  const connected = await fetch(`${origin}/remote/api/connect`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Fictional tablet', code: 'fictional-stage-code' }) });
  const headers = { Cookie: connected.headers.get('set-cookie').split(';')[0] };
  const get = (known = '') => fetch(`${origin}/remote/api/stage?known=${known}`, { headers });
  assert.equal((await get()).status, 403);
  const [request] = (await main.remoteStatus()).pending;
  await main.approveRequest(request.id, 'view');
  const off = await (await get()).json();
  assert.deepEqual([off.view.enabled, off.view.text], [false, null]);
  assert.throws(() => main.setStageMessage('Too early'), /Turn on Stage view/);
  await assert.rejects(main.startStage({ ...options, minutes: 0 }, null), /valid Stage view/);

  await main.startStage(options, null);
  const first = await (await get(off.revision)).json();
  assert.deepEqual([first.view.text, first.view.next.text], [slides[0].text, slides[1].text]);
  // Same picture: the answer waits. Typing answers it straight away.
  let answered = false;
  const waiting = get(first.revision).then((response) => { answered = true; return response.json(); });
  main.refreshStage();
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(answered, false);
  const typed = Date.now();
  main.setStageMessage('F');
  assert.equal((await waiting).view.message, 'F');
  assert.ok(Date.now() - typed < 500);
  projection = song(1);
  main.refreshStage();
  assert.equal((await (await get(first.revision)).json()).view.text, slides[1].text);
  assert.throws(() => main.setStageMessage('x'.repeat(201)), /200 characters/);

  main.changeStageTimer({ action: 'set', mode: 'down', minutes: 5 });
  main.changeStageTimer({ action: 'start' });
  assert.throws(() => main.changeStageTimer({ action: 'set', mode: 'up', minutes: 5 }), /Pause the timer/);
  const timer = main.changeStageTimer({ action: 'pause' }).timer;
  assert.deepEqual([timer.startedAt, timer.seconds, timer.elapsed < 1000], [null, 300, true]);
  for (const bad of [null, { action: 'set', mode: 'down', minutes: 1.5 }, { action: 'other' }]) assert.throws(() => main.changeStageTimer(bad), /whole minutes/);

  const { revision } = await (await get()).json();
  const held = get(revision);
  await new Promise((resolve) => setTimeout(resolve, 200));
  await main.revokeRemoteDevice(request.id);
  main.wakeStage();
  assert.equal((await held).status, 403);
  assert.deepEqual([main.stopStage().enabled, main.getStage().message], [false, '']);
});
