const { test } = require('node:test');
const assert = require('node:assert/strict');
const { remoteQrMatrix } = require('../dist-electron/shared/remoteQr.js');

test('encodes local remote URLs as distinct QR matrices', () => {
  const first = remoteQrMatrix('http://192.168.1.25:47836/remote');
  const second = remoteQrMatrix('http://192.168.1.26:47836/remote');
  assert.equal(first.length, 29);
  assert.ok(first.every((row) => row.length === 29 && row.every((cell) => typeof cell === 'boolean')));
  assert.notDeepEqual(first, second);
});

test('rejects credentials, non-remote paths and malformed addresses', () => {
  for (const address of [
    'https://192.168.1.25:47836/remote',
    'http://user:password@192.168.1.25:47836/remote',
    'http://192.168.1.25:47836/remote?code=secret',
    'http://192.168.1.25:47836/remote#token',
    'http://192.168.1.25:47836/mirror',
    'http://example.com:47836/remote',
    'not a URL',
  ]) assert.throws(() => remoteQrMatrix(address), /address|URL/i);
});

test('encodes only the explicit Chat endpoint when requested', () => {
  const matrix = remoteQrMatrix('http://192.168.1.25:47837/chat', 'chat');
  assert.equal(matrix.length, 29);
  assert.throws(() => remoteQrMatrix('http://192.168.1.25:47837/chat'), /address/i);
  assert.throws(() => remoteQrMatrix('http://192.168.1.25:47837/chat?code=secret', 'chat'), /address/i);
  assert.throws(() => remoteQrMatrix('http://192.168.1.25:47836/remote', 'chat'), /address/i);
});

test('encodes only the explicit Stage view endpoint when requested', () => {
  assert.equal(remoteQrMatrix('http://192.168.1.25:47836/stageview', 'stage').length, 29);
  assert.equal(remoteQrMatrix('http://255.255.255.255:47836/stageview', 'stage').length, 29);
  assert.throws(() => remoteQrMatrix('http://192.168.1.25:47836/stageview'), /address/i);
  assert.throws(() => remoteQrMatrix('http://192.168.1.25:47836/stageview?code=secret', 'stage'), /address/i);
  assert.throws(() => remoteQrMatrix('http://192.168.1.25:47837/stageview', 'stage'), /address/i);
});
