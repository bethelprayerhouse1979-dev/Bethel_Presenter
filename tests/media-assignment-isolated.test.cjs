'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsPromises = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

if (!process.env.PRESENTER_MEDIA_TEST_BUILD) throw new Error('Set PRESENTER_MEDIA_TEST_BUILD to the isolated TypeScript output directory.');
let profile;
const originalLoad = Module._load;
let media;
try {
  Module._load = function (request, parent, main) {
    if (request === 'electron') return {
      app: { getPath(name) { if (name !== 'userData' || !profile) throw new Error('Unexpected app path'); return profile; } },
      dialog: {},
    };
    return originalLoad.call(this, request, parent, main);
  };
  media = require(path.join(process.env.PRESENTER_MEDIA_TEST_BUILD, 'electron', 'media.cjs'));
} finally {
  Module._load = originalLoad;
}

const first = '11111111-1111-4111-8111-111111111111';
const second = '22222222-2222-4222-8222-222222222222';
const initial = () => ({
  version: 1,
  items: [
    { id: first, name: 'Fictional first.png', type: 'image', loop: false, bundled: false, extension: 'png' },
    { id: second, name: 'Fictional second.png', type: 'image', loop: false, bundled: false, extension: 'png' },
  ],
  assignments: { intro: 'default-intro', prayer: first, announcement: null, communion: null,
    monthlyPromise: null, yearlyPromise: null, specialNotice: null, outro: 'default-outro-loop' },
  backgroundId: first, logo: { style: 'static-red', position: 'top-left', onMedia: true }, audio: true,
});

test('local shortcut updates compare the reviewed assignment and survive failures and restarts', async (t) => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'presenter-media-review-'));
  const root = profile;
  t.after(() => { profile = undefined; fs.rmSync(root, { recursive: true }); });
  const mediaDir = path.join(root, 'media');
  fs.mkdirSync(mediaDir);
  const config = path.join(root, 'media-library.json');
  const disk = initial();
  fs.writeFileSync(config, JSON.stringify(disk));
  const firstFile = path.join(mediaDir, `${first}.png`);
  const secondFile = path.join(mediaDir, `${second}.png`);
  fs.writeFileSync(firstFile, 'fictional first file');
  fs.writeFileSync(secondFile, 'fictional second file');
  const interrupted = `${config}.33333333-3333-4333-8333-333333333333.tmp`;
  fs.writeFileSync(interrupted, '{"fictional unfinished write":true}');

  await media.initializeMedia();
  assert.equal(media.getMediaLibrary().assignments.prayer, first);
  assert.equal(fs.readFileSync(interrupted, 'utf8'), '{"fictional unfinished write":true}');
  const replaced = await media.assignMedia('prayer', second, first);
  assert.equal(replaced.assignments.prayer, second);
  const afterReplace = fs.readFileSync(config, 'utf8');
  await assert.rejects(media.assignMedia('prayer', null, first), /changed since it was reviewed/i);
  assert.equal(fs.readFileSync(config, 'utf8'), afterReplace);
  await assert.rejects(media.assignMedia('prayer', null, undefined), /valid shortcut/i);
  fs.unlinkSync(secondFile);
  await assert.rejects(media.assignMedia('prayer', second, second), /ENOENT/i);
  fs.writeFileSync(secondFile, 'fictional second file');

  const outcomes = await Promise.allSettled([
    media.assignMedia('prayer', first, second),
    media.assignMedia('prayer', null, second),
  ]);
  assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(outcomes.filter((result) => result.status === 'rejected').length, 1);
  assert.equal(media.getMediaLibrary().assignments.prayer, first);

  const originalRename = fsPromises.rename;
  try {
    fsPromises.rename = async (source, destination) => {
      if (destination === config) throw new Error('simulated config write interruption');
      return originalRename(source, destination);
    };
    await assert.rejects(media.assignMedia('prayer', second, first), /simulated config write interruption/i);
  } finally {
    fsPromises.rename = originalRename;
  }
  assert.equal(media.getMediaLibrary().assignments.prayer, first);
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).assignments.prayer, first);
  assert.deepEqual(fs.readdirSync(root).filter((name) => name.endsWith('.tmp')),
    [path.basename(interrupted)]);

  fs.unlinkSync(secondFile);
  await assert.rejects(media.assignMedia('prayer', second, first), /ENOENT/i);
  assert.equal(media.getMediaLibrary().assignments.prayer, first);
  fs.writeFileSync(secondFile, 'fictional second file');
  await media.assignMedia('prayer', null, first);
  await media.initializeMedia();
  const saved = media.getMediaLibrary();
  assert.equal(saved.assignments.prayer, null);
  assert.equal(saved.assignments.intro, 'default-intro');
  assert.equal(saved.assignments.outro, 'default-outro-loop');
  assert.equal(saved.backgroundId, first);
  assert.deepEqual(saved.logo, disk.logo);
  assert.equal(saved.audio, true);
  assert.equal(fs.readFileSync(firstFile, 'utf8'), 'fictional first file');
  assert.equal(fs.readFileSync(secondFile, 'utf8'), 'fictional second file');
});
