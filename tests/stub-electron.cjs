'use strict';

// Loads one compiled main-process module with a stand-in for Electron and Windows secure storage.
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');

const build = path.join(__dirname, '..', 'dist-electron');
Object.defineProperty(process, 'platform', { ...Object.getOwnPropertyDescriptor(process, 'platform'), value: 'win32' });

function loadModules(t, names) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'bethel-main-'));
  const flip = (value) => Buffer.from(value.map((byte) => byte ^ 0x5a));
  const electron = { app: { getPath: () => userData, isPackaged: false, getAppPath: () => path.join(__dirname, '..') }, BrowserWindow: class {}, dialog: {}, nativeImage: {},
    safeStorage: { isEncryptionAvailable: () => true, encryptString: (value) => flip(Buffer.from(value, 'utf8')), decryptString: (value) => flip(value).toString('utf8') } };
  const load = Module._load;
  for (const key of Object.keys(require.cache)) if (key.startsWith(build)) delete require.cache[key];
  Module._load = function (request, ...rest) { return request === 'electron' ? electron : load.call(this, request, ...rest); };
  try {
    t.after(() => fs.rmSync(userData, { recursive: true, force: true }));
    return { userData, electron, ...Object.assign({}, ...names.map((name) => require(path.join(build, 'electron', `${name}.cjs`)))) };
  } finally { Module._load = load; }
}

module.exports = { loadModules };
