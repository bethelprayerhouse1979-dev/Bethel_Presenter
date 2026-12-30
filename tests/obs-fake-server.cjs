'use strict';

// A small fictional OBS Studio that speaks the obs-websocket 5.x JSON protocol on loopback.
const http = require('node:http');
const { createHash } = require('node:crypto');

const hash = (value) => createHash('sha256').update(value, 'utf8').digest('base64');
const picture = 'data:image/jpg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';

async function startFakeObs({ password = null, port = 0, host = '127.0.0.1' } = {}) {
  const obs = {
    scenes: ['Welcome', 'Sermon', 'Closing'], program: 'Welcome', preview: null, studio: false,
    transitions: ['Cut', 'Fade'], transition: 'Fade', duration: 300, stream: false, record: false, paused: false, camera: false,
    audio: { 'Pulpit mic': { muted: false, db: -6 }, 'Desktop Audio': { muted: true, db: 0 } }, silentInputs: ['Camera'],
    items: { Welcome: [['Camera', true], ['Lower third', true]], Sermon: [['Camera', true]], Closing: [] },
    groups: {}, inputKinds: { Camera: 'dshow_input', 'Lower third': 'browser_source' },
    requests: [], frozen: false, rejected: 0, rejectNext: null, rejectSources: new Set(), afterRequest: null,
  };
  const clients = new Set();
  const frame = (opcode, payload) => {
    const size = payload.length;
    const head = size < 126 ? Buffer.from([0x80 | opcode, size])
      : size < 65536 ? Buffer.from([0x80 | opcode, 126, size >> 8, size & 255])
        : Buffer.concat([Buffer.from([0x80 | opcode, 127, 0, 0, 0, 0]), (() => { const b = Buffer.alloc(4); b.writeUInt32BE(size); return b; })()]);
    return Buffer.concat([head, payload]);
  };
  const send = (client, op, d) => { if (!client.socket.destroyed) client.socket.write(frame(1, Buffer.from(JSON.stringify({ op, d })))); };
  const close = (client, code) => { const body = Buffer.alloc(2); body.writeUInt16BE(code); client.socket.end(frame(8, body)); };
  const event = (eventType, eventData = {}) => { for (const client of clients) if (client.identified) send(client, 5, { eventType, eventIntent: 1, eventData }); };

  const actions = {
    GetVersion: () => ({ obsVersion: '32.0.0', obsWebSocketVersion: '5.6.0', rpcVersion: 1 }),
    GetSceneList: () => ({ currentProgramSceneName: obs.program, currentPreviewSceneName: obs.studio ? obs.preview : null,
      scenes: [...obs.scenes].reverse().map((sceneName, sceneIndex) => ({ sceneName, sceneIndex })) }),
    GetStudioModeEnabled: () => ({ studioModeEnabled: obs.studio }),
    GetSceneTransitionList: () => ({ currentSceneTransitionName: obs.transition, transitions: obs.transitions.map((transitionName) => ({ transitionName })) }),
    GetCurrentSceneTransition: () => ({ transitionName: obs.transition, transitionDuration: obs.transition === 'Cut' ? null : obs.duration }),
    GetStreamStatus: () => ({ outputActive: obs.stream, outputReconnecting: false, outputTimecode: '00:01:02.345', outputSkippedFrames: 5, outputTotalFrames: 1000 }),
    GetRecordStatus: () => ({ outputActive: obs.record, outputPaused: obs.paused, outputTimecode: '00:00:09.000' }),
    GetVirtualCamStatus: () => ({ outputActive: obs.camera }),
    GetStats: () => ({ activeFps: 30, cpuUsage: 4.2, availableDiskSpace: 204800 }),
    GetInputList: () => ({ inputs: [...new Set([...Object.keys(obs.audio), ...obs.silentInputs, ...Object.keys(obs.inputKinds)])]
      .map((inputName) => ({ inputName, inputKind: obs.inputKinds[inputName] ?? 'audio_input_capture' })) }),
    GetInputMute: ({ inputName }) => obs.audio[inputName] ? { inputMuted: obs.audio[inputName].muted } : null,
    GetInputVolume: ({ inputName }) => obs.audio[inputName] ? { inputVolumeDb: obs.audio[inputName].db, inputVolumeMul: 1 } : null,
    GetSceneItemList: ({ sceneName }) => obs.items[sceneName] ? { sceneItems: sceneItems(obs.items[sceneName]) } : null,
    GetGroupSceneItemList: ({ sceneName }) => obs.groups[sceneName] ? { sceneItems: sceneItems(obs.groups[sceneName]) } : null,
    GetSourceScreenshot: () => ({ imageData: picture }),
    TriggerMediaInputAction: ({ inputName }) => obs.rejectSources.has(inputName) ? null : {},
    PressInputPropertiesButton: ({ inputName }) => obs.rejectSources.has(inputName) ? null : {},
    SetCurrentProgramScene: ({ sceneName }) => { obs.program = sceneName; event('CurrentProgramSceneChanged', { sceneName }); return {}; },
    SetCurrentPreviewScene: ({ sceneName }) => { if (!obs.studio) return null; obs.preview = sceneName; event('CurrentPreviewSceneChanged', { sceneName }); return {}; },
    SetStudioModeEnabled: ({ studioModeEnabled }) => { obs.studio = studioModeEnabled; obs.preview = studioModeEnabled ? obs.program : null; event('StudioModeStateChanged', { studioModeEnabled }); return {}; },
    TriggerStudioModeTransition: () => { [obs.program, obs.preview] = [obs.preview, obs.program]; event('CurrentProgramSceneChanged', { sceneName: obs.program }); event('CurrentPreviewSceneChanged', { sceneName: obs.preview }); return {}; },
    SetCurrentSceneTransition: ({ transitionName }) => { obs.transition = transitionName; event('CurrentSceneTransitionChanged', { transitionName }); return {}; },
    SetCurrentSceneTransitionDuration: ({ transitionDuration }) => { obs.duration = transitionDuration; event('CurrentSceneTransitionDurationChanged', { transitionDuration }); return {}; },
    SetInputMute: ({ inputName, inputMuted }) => { obs.audio[inputName].muted = inputMuted; event('InputMuteStateChanged', { inputName, inputMuted }); return {}; },
    SetInputVolume: ({ inputName, inputVolumeDb }) => { obs.audio[inputName].db = inputVolumeDb; event('InputVolumeChanged', { inputName, inputVolumeDb }); return {}; },
    SetSceneItemEnabled: ({ sceneName, sceneItemId, sceneItemEnabled }) => { obs.items[sceneName][sceneItemId - 1][1] = sceneItemEnabled; event('SceneItemEnableStateChanged', { sceneName, sceneItemId, sceneItemEnabled }); return {}; },
  };
  function sceneItems(items) {
    return items.map(([sourceName, sceneItemEnabled], index) => ({
      sceneItemId: index + 1, sourceName, sceneItemEnabled,
      sourceType: obs.scenes.includes(sourceName) || obs.groups[sourceName] ? 'OBS_SOURCE_TYPE_SCENE' : 'OBS_SOURCE_TYPE_INPUT',
      ...(obs.groups[sourceName] ? { isGroup: true } : {}),
    }));
  }
  const output = (field, type, active) => () => {
    if (obs[field] === active) return null;
    obs[field] = active;
    event(type, { outputActive: false, outputState: `OBS_WEBSOCKET_OUTPUT_${active ? 'STARTING' : 'STOPPING'}` });
    event(type, { outputActive: active, outputState: `OBS_WEBSOCKET_OUTPUT_${active ? 'STARTED' : 'STOPPED'}` });
    return {};
  };
  Object.assign(actions, { StartStream: output('stream', 'StreamStateChanged', true), StopStream: output('stream', 'StreamStateChanged', false),
    StartRecord: output('record', 'RecordStateChanged', true), StopRecord: output('record', 'RecordStateChanged', false),
    StartVirtualCam: output('camera', 'VirtualcamStateChanged', true), StopVirtualCam: output('camera', 'VirtualcamStateChanged', false),
    PauseRecord: () => { obs.paused = true; event('RecordStateChanged', { outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_PAUSED' }); return {}; },
    ResumeRecord: () => { obs.paused = false; event('RecordStateChanged', { outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_RESUMED' }); return {}; } });

  function receive(client, { op, d }) {
    if (obs.frozen) return;
    if (op === 1 && !client.identified) {
      if (password !== null && d.authentication !== hash(hash(password + client.salt) + client.challenge)) { obs.rejected += 1; close(client, 4009); return; }
      client.identified = true; send(client, 2, { negotiatedRpcVersion: 1 }); return;
    }
    if (op !== 6 || !client.identified) { close(client, 4007); return; }
    obs.requests.push({ type: d.requestType, data: d.requestData ?? null });
    const refused = obs.rejectNext === d.requestType;
    if (refused) obs.rejectNext = null;
    const responseData = refused ? null : actions[d.requestType]?.(d.requestData ?? {}) ?? null;
    if (obs.afterRequest) obs.afterRequest(d.requestType, d.requestData ?? {});
    send(client, 7, { requestType: d.requestType, requestId: d.requestId,
      requestStatus: responseData ? { result: true, code: 100 } : { result: false, code: 604, comment: 'Fictional refusal.' }, ...(responseData ? { responseData } : {}) });
  }

  const server = http.createServer((_request, response) => { response.writeHead(426); response.end(); });
  server.on('upgrade', (request, socket) => {
    const accept = createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const client = { socket, identified: false, salt: 'fictional-salt', challenge: `fictional-challenge-${clients.size}` };
    clients.add(client);
    let buffer = Buffer.alloc(0);
    socket.on('error', () => {});
    socket.on('close', () => clients.delete(client));
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        if (buffer.length < 2) return;
        let size = buffer[1] & 127, start = 2;
        if (size === 126) { if (buffer.length < 4) return; size = buffer.readUInt16BE(2); start = 4; }
        else if (size === 127) { if (buffer.length < 10) return; size = Number(buffer.readBigUInt64BE(2)); start = 10; }
        if (buffer.length < start + 4 + size) return;
        const mask = buffer.subarray(start, start + 4);
        const payload = Buffer.from(buffer.subarray(start + 4, start + 4 + size)).map((byte, index) => byte ^ mask[index % 4]);
        const opcode = buffer[0] & 15;
        buffer = buffer.subarray(start + 4 + size);
        if (opcode === 8) { socket.end(frame(8, payload)); return; }
        if (opcode === 1) receive(client, JSON.parse(Buffer.from(payload).toString('utf8')));
      }
    });
    send(client, 0, { obsStudioVersion: '32.0.0', obsWebSocketVersion: '5.6.0', rpcVersion: 1,
      ...(password === null ? {} : { authentication: { salt: client.salt, challenge: client.challenge } }) });
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  return Object.assign(obs, { port: server.address().port, event, clients,
    drop: () => { for (const client of clients) client.socket.destroy(); },
    kick: (code) => { for (const client of clients) close(client, code); },
    stop: () => new Promise((resolve) => { for (const client of clients) client.socket.destroy(); server.close(() => resolve()); }) });
}

module.exports = { startFakeObs };
