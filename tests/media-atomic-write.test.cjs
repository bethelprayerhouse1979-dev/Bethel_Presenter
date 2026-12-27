const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const modulePath = path.join(__dirname, '..', 'dist-electron', 'electron', 'media.cjs');

test('media library retries temporary Windows locks and preserves data on persistent failure', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bethel-media-atomic-'));
  const load = Module._load, rename = fs.rename, platform = Object.getOwnPropertyDescriptor(process, 'platform');
  t.after(async () => {
    fs.rename = rename;
    Object.defineProperty(process, 'platform', platform);
    delete require.cache[modulePath];
    await fs.rm(root, { recursive: true, force: true });
  });
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  let media;
  try {
    Module._load = function (request, parent, main) {
      if (request === 'electron') return { app: { getPath: () => root }, dialog: {} };
      return load.call(this, request, parent, main);
    };
    delete require.cache[modulePath];
    media = require(modulePath);
  } finally { Module._load = load; }
  await media.initializeMedia();
  await media.setBackground('solid-cream');
  const file = path.join(root, 'media-library.json');
  const previous = await fs.readFile(file, 'utf8');
  let attempts = 0, temporary;
  fs.rename = async (source, destination) => {
    if (destination === file) {
      attempts++;
      temporary ??= source;
      assert.equal(source, temporary);
      assert.equal(await fs.readFile(file, 'utf8'), previous);
      if (attempts < 3) throw Object.assign(new Error('Temporary file lock'), { code: 'EPERM' });
    }
    return rename(source, destination);
  };
  await media.setBackground('solid-wine');
  assert.equal(attempts, 3);
  const saved = await fs.readFile(file, 'utf8');
  assert.equal(JSON.parse(saved).backgroundId, 'solid-wine');
  attempts = 0;
  fs.rename = async () => { attempts++; throw Object.assign(new Error('Persistent file lock'), { code: 'EPERM' }); };
  await assert.rejects(media.setBackground('solid-cream'), /Persistent file lock/);
  assert.equal(attempts, 5);
  assert.equal(await fs.readFile(file, 'utf8'), saved);
  assert.equal(media.getMediaLibrary().backgroundId, 'solid-wine');
  assert.deepEqual((await fs.readdir(root)).filter((name) => name.endsWith('.tmp')), []);
});
