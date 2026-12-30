'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const { startFakeObs } = require('./obs-fake-server.cjs');

const build = path.join(__dirname, '..', 'dist-electron');
Object.defineProperty(process, 'platform', { ...Object.getOwnPropertyDescriptor(process, 'platform'), value: 'win32' });

// Each test gets its own copy of the module, profile and stubbed Electron.
function presenter(t, { userData = fs.mkdtempSync(path.join(os.tmpdir(), 'bethel-obs-control-')), secure = true } = {}) {
  const electron = { app: { getPath: () => userData, isPackaged: false, getAppPath: () => path.join(__dirname, '..') }, BrowserWindow: class {}, dialog: {}, nativeImage: {},
    safeStorage: { isEncryptionAvailable: () => secure, encryptString: (value) => Buffer.from(value, 'utf8').map((byte) => byte ^ 0x5a),
      decryptString: (value) => Buffer.from(value.map((byte) => byte ^ 0x5a)).toString('utf8') } };
  const load = Module._load;
  for (const key of Object.keys(require.cache)) if (key.startsWith(build)) delete require.cache[key];
  Module._load = function (request, ...rest) { return request === 'electron' ? electron : load.call(this, request, ...rest); };
  let control;
  try { control = require(path.join(build, 'electron', 'obsControl.cjs')); } finally { Module._load = load; }
  const changes = [];
  t.after(() => { control.closeObsControl(); fs.rmSync(userData, { recursive: true, force: true }); });
  return { ...control, userData, changes, start: () => control.startObsControl((state) => changes.push(state)) };
}

async function fakeObs(t, options) {
  const obs = await startFakeObs(options);
  t.after(() => obs.stop());
  return obs;
}

async function until(control, check, timeout = 4000) {
  const end = Date.now() + timeout;
  for (;;) {
    const state = await control.getObsControl();
    if (check(state)) return state;
    if (Date.now() > end) assert.fail(`Timed out. Last state: ${JSON.stringify(state)}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const connection = (obs, extra) => ({ host: '127.0.0.1', port: obs.port, password: null, savePassword: true, autoConnect: false, ...extra });

describe('OBS control', { concurrency: true }, () => {
  test('connects, shows OBS order and switches the live scene', async (t) => {
    const obs = await fakeObs(t);
    const control = presenter(t);
    control.start();
    const state = await control.connectObs(connection(obs));
    assert.equal(state.connection, 'connected');
    assert.deepEqual(state.scenes, ['Welcome', 'Sermon', 'Closing']);
    assert.equal(state.programScene, 'Welcome');
    assert.deepEqual(state.audio, [{ name: 'Pulpit mic', muted: false, volumeDb: -6 }, { name: 'Desktop Audio', muted: true, volumeDb: 0 }]);
    assert.deepEqual(state.items.map((item) => item.name), ['Lower third', 'Camera']);
    await control.obsAction({ kind: 'scene', target: 'program', scene: 'Sermon' });
    const next = await until(control, (value) => value.programScene === 'Sermon' && value.itemsScene === 'Sermon');
    assert.deepEqual(next.items.map((item) => item.name), ['Camera']);
    await assert.rejects(control.obsAction({ kind: 'scene', target: 'program', scene: 'Missing' }), /no longer in OBS/);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(control.changes.at(-1).programScene, 'Sermon');
  });

  test('Studio Mode choices never reach the broadcast until Transition', async (t) => {
    const obs = await fakeObs(t);
    const control = presenter(t);
    await control.connectObs(connection(obs));
    await control.obsAction({ kind: 'studio-mode', enabled: true });
    await until(control, (value) => value.studioMode && value.previewScene === 'Welcome');
    await assert.rejects(control.obsAction({ kind: 'scene', target: 'program', scene: 'Sermon' }), /Studio Mode changed/);
    await control.obsAction({ kind: 'scene', target: 'preview', scene: 'Sermon' });
    await until(control, (value) => value.previewScene === 'Sermon');
    assert.equal(obs.program, 'Welcome');
    await control.obsAction({ kind: 'transition' });
    await until(control, (value) => value.programScene === 'Sermon');
    assert.equal(obs.requests.some((item) => item.type === 'SetCurrentProgramScene'), false);
    await control.obsAction({ kind: 'studio-mode', enabled: false });
    await until(control, (value) => !value.studioMode && value.previewScene === null);
    await assert.rejects(control.obsAction({ kind: 'scene', target: 'preview', scene: 'Closing' }), /Studio Mode changed/);
    await assert.rejects(control.obsAction({ kind: 'transition' }), /Turn on Studio Mode/);
  });

  test('checks the actual Studio Mode before switching a scene', async (t) => {
    const obs = await fakeObs(t);
    const control = presenter(t);
    await control.connectObs(connection(obs));
    obs.studio = true;
    obs.preview = 'Welcome';
    await assert.rejects(control.obsAction({ kind: 'scene', target: 'program', scene: 'Sermon' }), /Studio Mode changed/);
    assert.equal(obs.program, 'Welcome');
    assert.equal(obs.requests.some((item) => item.type === 'SetCurrentProgramScene'), false);
  });

  test('restarts visible Preview inputs, skipping nested and hidden Live references', async (t) => {
    const obs = await fakeObs(t);
    obs.studio = true; obs.preview = 'Sermon';
    obs.scenes.push('Nested Live');
    obs.items.Welcome = [['Nested Live', false]];
    obs.items['Nested Live'] = [['Shared video', false], ['Shared browser', true]];
    obs.items.Sermon = [['Preview group', true], ['Hidden video', false], ['Camera', true]];
    obs.groups['Preview group'] = [['Shared video', true], ['Shared browser', true], ['Preview video', true],
      ['Preview browser', true], ['Preview video', true], ['Hidden group video', false]];
    Object.assign(obs.inputKinds, { 'Shared video': 'ffmpeg_source', 'Shared browser': 'browser_source',
      'Preview video': 'ffmpeg_source', 'Preview browser': 'browser_source', 'Hidden video': 'ffmpeg_source',
      'Hidden group video': 'vlc_source' });
    const control = presenter(t);
    await control.connectObs(connection(obs));
    const result = await control.restartObsPreview('Sermon');
    assert.deepEqual(result.restarted, ['Preview video', 'Preview browser']);
    assert.deepEqual(result.skippedShared, ['Shared video', 'Shared browser']);
    assert.deepEqual(result.unsupported, ['Camera']);
    assert.deepEqual(result.failed, []);
    assert.equal(result.stopped, null);
    const actions = obs.requests.filter((item) => item.type === 'TriggerMediaInputAction' || item.type === 'PressInputPropertiesButton');
    assert.deepEqual(actions, [
      { type: 'TriggerMediaInputAction', data: { inputName: 'Preview video', mediaAction: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART' } },
      { type: 'PressInputPropertiesButton', data: { inputName: 'Preview browser', propertyName: 'refreshnocache' } },
    ]);
    assert.equal(obs.program, 'Welcome');
    assert.equal(obs.requests.some((item) => item.type === 'TriggerStudioModeTransition'), false);
  });

  test('reports partial source failures and refuses unsafe or stale Preview checks', async (t) => {
    const obs = await fakeObs(t);
    obs.studio = true; obs.preview = 'Sermon';
    obs.items.Sermon = [['Video A', true], ['Video B', true]];
    Object.assign(obs.inputKinds, { 'Video A': 'ffmpeg_source', 'Video B': 'vlc_source' });
    obs.rejectSources.add('Video A');
    const control = presenter(t);
    await control.connectObs(connection(obs));
    const result = await control.restartObsPreview('Sermon');
    assert.deepEqual(result.restarted, ['Video B']);
    assert.match(result.failed[0].reason, /Fictional refusal/);
    assert.equal(result.failed[0].name, 'Video A');
    const before = obs.requests.filter((item) => item.type === 'TriggerMediaInputAction').length;
    await assert.rejects(control.restartObsPreview('Closing'), /Preview scene changed/);
    obs.rejectNext = 'GetSceneItemList';
    await assert.rejects(control.restartObsPreview('Sermon'), /Fictional refusal/);
    obs.studio = false;
    await assert.rejects(control.restartObsPreview('Sermon'), /Studio Mode/);
    assert.equal(obs.requests.filter((item) => item.type === 'TriggerMediaInputAction').length, before);
  });

  test('stops after partial work if OBS changes the Preview scene', async (t) => {
    const obs = await fakeObs(t);
    obs.studio = true; obs.preview = 'Sermon';
    obs.items.Sermon = [['Video A', true], ['Video B', true]];
    Object.assign(obs.inputKinds, { 'Video A': 'ffmpeg_source', 'Video B': 'ffmpeg_source' });
    const control = presenter(t);
    await control.connectObs(connection(obs));
    obs.afterRequest = (type) => {
      if (type !== 'TriggerMediaInputAction') return;
      obs.afterRequest = null;
      obs.preview = 'Closing';
      obs.event('CurrentPreviewSceneChanged', { sceneName: 'Closing' });
    };
    const result = await control.restartObsPreview('Sermon');
    assert.deepEqual(result.restarted, ['Video A']);
    assert.match(result.stopped, /Preview scene changed/);
    assert.equal(obs.requests.filter((item) => item.type === 'TriggerMediaInputAction').length, 1);
  });

  test('controls outputs, audio, sources and transitions and follows changes made in OBS', async (t) => {
    const obs = await fakeObs(t);
    const control = presenter(t);
    await control.connectObs(connection(obs));
    await control.obsAction({ kind: 'stream', active: true });
    await control.obsAction({ kind: 'record', active: true });
    await control.obsAction({ kind: 'record-pause', paused: true });
    await control.obsAction({ kind: 'virtual-camera', active: true });
    await until(control, (value) => value.stream === 'active' && value.record === 'paused' && value.virtualCamera === 'active');
    assert.deepEqual(await control.obsHealth(), { streamTimecode: '00:01:02.345', streamDroppedPercent: 0.5, recordTimecode: '00:00:09.000', fps: 30, cpu: 4.2, diskFreeMb: 204800 });
    await assert.rejects(control.obsAction({ kind: 'stream', active: true }), /Fictional refusal/);
    await control.obsAction({ kind: 'mute', input: 'Pulpit mic', muted: true });
    await control.obsAction({ kind: 'volume', input: 'Pulpit mic', db: -20 });
    await control.obsAction({ kind: 'scene-item', scene: 'Welcome', id: 2, enabled: false });
    await control.obsAction({ kind: 'select-transition', name: 'Cut' });
    await until(control, (value) => value.audio[0].muted && value.audio[0].volumeDb === -20 && !value.items[0].enabled &&
      value.transition === 'Cut' && value.transitionDuration === null);
    obs.scenes.push('Announcements'); obs.event('SceneListChanged');
    obs.stream = false; obs.event('StreamStateChanged', { outputActive: false, outputState: 'OBS_WEBSOCKET_OUTPUT_STOPPED' });
    await until(control, (value) => value.scenes.includes('Announcements') && value.stream === 'stopped');
    const pictures = await control.obsPictures();
    assert.match(pictures.program, /^data:image\/jpeg;base64,/);
    assert.equal(pictures.preview, null);
  });

  test('rejects malformed actions and addresses without contacting OBS', async (t) => {
    const obs = await fakeObs(t);
    const control = presenter(t);
    await control.connectObs(connection(obs));
    const before = obs.requests.length;
    for (const value of [null, {}, { kind: 'shutdown' }, { kind: 'volume', input: 'Pulpit mic', db: 40 }, { kind: 'stream', active: 'yes' },
      { kind: 'scene', target: 'program', scene: 'Sermon', extra: 1 }, { kind: 'transition-duration', milliseconds: 10 }]) {
      await assert.rejects(control.obsAction(value), /Invalid OBS action/);
    }
    assert.equal(obs.requests.slice(before).filter((item) => item.type !== 'GetStreamStatus').length, 0);
    for (const host of ['', 'http://x', 'user@host', 'a b', '127.0.0.1/path', '-x']) await assert.rejects(control.connectObs(connection(obs, { host })), /address/);
    await assert.rejects(control.connectObs(connection(obs, { port: 70000 })), /port/);
  });

  test('keeps the password encrypted, reuses it only for the same address and forgets it', async (t) => {
    const obs = await fakeObs(t, { password: 'fictional-secret' });
    const other = await fakeObs(t, { password: 'fictional-secret' });
    const control = presenter(t);
    await assert.rejects(control.connectObs(connection(obs)), /needs its WebSocket password/);
    await assert.rejects(control.connectObs(connection(obs, { password: 'wrong' })), /rejected the password/);
    assert.equal((await control.getObsControl()).connection, 'disconnected');
    assert.equal(fs.existsSync(path.join(control.userData, 'obs-control')), false);
    assert.equal((await control.connectObs(connection(obs, { password: 'fictional-secret' }))).passwordSaved, true);
    for (const name of fs.readdirSync(path.join(control.userData, 'obs-control'))) {
      assert.equal(fs.readFileSync(path.join(control.userData, 'obs-control', name)).includes('fictional-secret'), false);
    }
    await control.disconnectObs();
    assert.equal((await control.connectObs(connection(obs))).connection, 'connected');
    const rejected = other.rejected;
    await assert.rejects(control.connectObs(connection(other)), /needs its WebSocket password/);
    assert.equal(other.rejected, rejected);
    const cleared = await control.forgetObs();
    assert.deepEqual([cleared.passwordSaved, cleared.port, fs.readdirSync(path.join(control.userData, 'obs-control'))], [false, 4455, []]);
  });

  test('connects for the session but reports when the password cannot be protected', async (t) => {
    const obs = await fakeObs(t, { password: 'fictional-secret' });
    const control = presenter(t, { secure: false });
    const state = await control.connectObs(connection(obs, { password: 'fictional-secret' }));
    assert.deepEqual([state.connection, state.passwordSaved], ['connected', false]);
    assert.match(state.notice, /password was not saved/);
    assert.equal(fs.existsSync(path.join(control.userData, 'obs-control', 'password.bin')), false);
  });

  test('clears old state when the connection drops, then reconnects by itself', async (t) => {
    const obs = await fakeObs(t, { password: 'fictional-secret' });
    const control = presenter(t);
    await control.connectObs(connection(obs, { password: 'fictional-secret', savePassword: false }));
    obs.program = 'Closing';
    obs.drop();
    const waiting = await until(control, (value) => value.connection === 'reconnecting');
    assert.deepEqual([waiting.scenes, waiting.programScene, waiting.stream], [[], null, 'stopped']);
    await assert.rejects(control.obsAction({ kind: 'stream', active: true }), /not connected/);
    await until(control, (value) => value.connection === 'connected' && value.programScene === 'Closing');
    assert.equal(obs.requests.some((item) => item.type === 'StartStream'), false);
  });

  test('does not fight OBS after being disconnected on purpose', async (t) => {
    const obs = await fakeObs(t);
    const control = presenter(t);
    await control.connectObs(connection(obs));
    obs.kick(4011);
    const state = await until(control, (value) => value.connection === 'disconnected');
    assert.match(state.error, /OBS disconnected Presenter/);
    await control.connectObs(connection(obs));
    obs.drop();
    await until(control, (value) => value.connection === 'reconnecting');
    await control.disconnectObs();
    await new Promise((resolve) => setTimeout(resolve, 2500));
    assert.equal((await control.getObsControl()).connection, 'disconnected');
    assert.equal(obs.clients.size, 0);
  });

  test('notices when OBS stops answering without closing the connection', async (t) => {
    const obs = await fakeObs(t);
    const control = presenter(t);
    await control.connectObs(connection(obs));
    obs.frozen = true;
    const state = await until(control, (value) => value.connection === 'reconnecting', 13_000);
    assert.match(state.error, /stopped responding/);
  });

  test('starts automatically only when asked to', async (t) => {
    const obs = await fakeObs(t, { password: 'fictional-secret' });
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'bethel-obs-auto-'));
    const first = presenter(t, { userData });
    await first.connectObs(connection(obs, { password: 'fictional-secret' }));
    first.closeObsControl();
    const second = presenter(t, { userData });
    second.start();
    await new Promise((resolve) => setTimeout(resolve, 2500));
    assert.equal((await second.getObsControl()).connection, 'disconnected');
    await second.connectObs(connection(obs, { autoConnect: true }));
    second.closeObsControl();
    const third = presenter(t, { userData });
    third.start();
    await until(third, (value) => value.connection === 'connected', 6000);
  });

  test('finds OBS but ignores other services on the port', async (t) => {
    const obs = await fakeObs(t, { password: 'fictional-secret' });
    const control = presenter(t);
    assert.deepEqual((await control.findObs(obs.port, ['127.0.0.1'])).found, [{ host: '127.0.0.1', port: obs.port, obsVersion: '32.0.0', needsPassword: true }]);
    const web = http.createServer((_request, response) => response.end('not OBS'));
    await new Promise((resolve) => web.listen(0, '127.0.0.1', resolve));
    t.after(() => web.close());
    assert.deepEqual((await control.findObs(web.address().port, ['127.0.0.1'])).found, []);
    const config = path.join(control.userData, 'obs-studio', 'plugin_config', 'obs-websocket', 'config.json');
    fs.mkdirSync(path.dirname(config), { recursive: true });
    fs.writeFileSync(config, JSON.stringify({ server_port: obs.port, server_password: 'private-test-value' }));
    const discovered = await control.findObs(web.address().port, ['127.0.0.1']);
    assert.deepEqual(discovered.found, [{ host: '127.0.0.1', port: obs.port, obsVersion: '32.0.0', needsPassword: true }]);
    assert.doesNotMatch(discovered.localNotice, /private-test-value/);
    const secondObs = await fakeObs(t);
    const both = await control.findObs(secondObs.port, ['127.0.0.1']);
    assert.deepEqual(new Set(both.found.map((item) => item.port)), new Set([obs.port, secondObs.port]));
    fs.writeFileSync(config, '{invalid json');
    assert.match((await control.findObs(web.address().port, ['127.0.0.1'])).localNotice, /invalid/);
    await assert.rejects(control.connectObs(connection(web.address(), {})), /Could not reach OBS/);
    await assert.rejects(control.findObs('4455', ['127.0.0.1']), /port/);
  });
});
