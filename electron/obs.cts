import { app, BrowserWindow, dialog, nativeImage } from 'electron';
import { randomUUID } from 'node:crypto';
import fs = require('node:fs/promises');
import path = require('node:path');
import { obsReferenceSize, isObsSlot, obsArtwork, obsDefaults, obsSlots } from '../shared/obs';
import { isProjectionFont } from '../shared/display';
import type { ObsConfig, ObsSettings, ObsSlot } from '../shared/obs';

const directory = () => path.join(app.getPath('userData'), 'obs');
const configPath = () => path.join(directory(), 'settings.json');
const maxImageBytes = 16 * 1024 * 1024;
const customPattern = /^custom-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let queue: Promise<void> = Promise.resolve();
let cached: ObsSettings | null = null;

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

function config(value: unknown, legacy = false): ObsConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid OBS output settings.');
  const item = value as Record<string, unknown>;
  const keys = ['graphic', 'graphicName', 'align', 'color', 'bibleLanguage', 'reference', 'layout', 'font', 'x', 'y', 'width', 'size', 'opacity',
    ...(legacy ? [] : ['secondaryFont', 'songLabel', 'logo', 'surface', 'height']),
    ...(!legacy && 'serviceMedia' in item ? ['serviceMedia'] : []),
    ...(!legacy && 'referenceSize' in item ? ['referenceSize'] : [])];
  const number = (name: string, min: number, max: number) => typeof item[name] === 'number' &&
    Number.isFinite(item[name]) && (item[name] as number) >= min && (item[name] as number) <= max;
  if (Object.keys(item).length !== keys.length || keys.some((key) => !(key in item)) ||
      typeof item.graphic !== 'string' || (item.graphic !== 'none' && !(obsArtwork as readonly string[]).includes(item.graphic) && !customPattern.test(item.graphic)) ||
      typeof item.graphicName !== 'string' || !item.graphicName.trim() || item.graphicName.length > 255 ||
      (item.align !== 'left' && item.align !== 'center' && item.align !== 'right') ||
      typeof item.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(item.color) ||
      (item.bibleLanguage !== 'primary' && item.bibleLanguage !== 'secondary' && item.bibleLanguage !== 'both') ||
      typeof item.reference !== 'boolean' || (item.layout !== 'stacked' && item.layout !== 'side-by-side') ||
      !isProjectionFont(item.font) || (legacy && item.font === 'baloo-classic') ||
      (!legacy && (item.secondaryFont !== 'same' && !isProjectionFont(item.secondaryFont) ||
        typeof item.songLabel !== 'boolean' || typeof item.logo !== 'boolean' ||
        (item.surface !== 'none' && item.surface !== 'lower-bar' && item.surface !== 'right-panel') ||
        !number('height', 5, 100))) ||
      (item.serviceMedia !== undefined && typeof item.serviceMedia !== 'boolean') ||
      !number('x', 0, 90) || !number('y', 0, 95) || !number('width', 10, 100) || !number('size', 1, 6) || !number('opacity', 0, 100) ||
      (item.referenceSize !== undefined && !number('referenceSize', 1, 6))) {
    throw new Error('Invalid OBS output settings.');
  }
  if ((item.x as number) + (item.width as number) > 100) throw new Error('Text left plus text width cannot exceed 100%.');
  if (!legacy && (item.y as number) + (item.height as number) > 100) throw new Error('Text top plus text height cannot exceed 100%.');
  return { graphic: item.graphic, graphicName: item.graphicName, align: item.align, color: item.color,
    bibleLanguage: item.bibleLanguage, reference: item.reference, layout: item.layout, font: item.font,
    secondaryFont: legacy ? 'same' : item.secondaryFont as ObsConfig['secondaryFont'],
    songLabel: legacy ? false : item.songLabel as boolean, logo: legacy ? false : item.logo as boolean,
    surface: legacy ? 'none' : item.surface as ObsConfig['surface'],
    x: item.x as number, y: item.y as number, width: item.width as number,
    height: legacy ? 100 - (item.y as number) : item.height as number, size: item.size as number, opacity: item.opacity as number,
    ...(item.serviceMedia === true ? { serviceMedia: true } : {}),
    ...(typeof item.referenceSize === 'number' && item.referenceSize !== obsReferenceSize ? { referenceSize: item.referenceSize } : {}) };
}

function parse(value: unknown): ObsSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('version' in value) || (value.version !== 1 && value.version !== 2) ||
      !('revision' in value) || typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
      !('outputs' in value) || !value.outputs || typeof value.outputs !== 'object' || Array.isArray(value.outputs) ||
      Object.keys(value).length !== 3 || Object.keys(value.outputs).length !== obsSlots.length) throw new Error('Invalid OBS settings file.');
  const outputs = {} as Record<ObsSlot, ObsConfig>;
  for (const slot of obsSlots) {
    if (!(slot in value.outputs)) throw new Error('An OBS output is missing from the settings file.');
    outputs[slot] = config((value.outputs as Record<string, unknown>)[slot], value.version === 1);
  }
  return { version: 2, revision: value.revision, outputs };
}

async function load(): Promise<ObsSettings> {
  if (cached) return cached;
  try {
    const bytes = await fs.readFile(configPath());
    if (!bytes.length || bytes.length > 128 * 1024) throw new Error('Invalid OBS settings file size.');
    cached = parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('OBS settings could not be loaded. Existing settings were not changed.', { cause: error });
    cached = { version: 2, revision: 0, outputs: structuredClone(obsDefaults) };
  }
  return cached;
}

export function getObsSettings(): Promise<ObsSettings> {
  return serialized(async () => structuredClone(await load()));
}

export function saveObsSettings(slot: unknown, value: unknown, expected: unknown): Promise<ObsSettings> {
  return serialized(async () => {
    if (!isObsSlot(slot)) throw new Error('Select a valid OBS output.');
    const current = await load();
    if (expected !== current.revision) throw new Error('OBS settings changed. Reload them before applying this draft.');
    const nextConfig = config(value);
    if (nextConfig.graphic !== 'none') await readObsArtwork(nextConfig.graphic);
    if (current.revision === Number.MAX_SAFE_INTEGER) throw new Error('OBS settings revision limit reached.');
    const next: ObsSettings = { version: 2, revision: current.revision + 1,
      outputs: { ...current.outputs, [slot]: nextConfig } };
    const folder = directory();
    await fs.mkdir(folder, { recursive: true });
    const temporary = path.join(folder, `settings-${randomUUID()}.tmp`);
    try {
      const handle = await fs.open(temporary, 'wx');
      try { await handle.writeFile(JSON.stringify(next), 'utf8'); await handle.sync(); } finally { await handle.close(); }
      parse(JSON.parse(await fs.readFile(temporary, 'utf8')));
      await fs.rename(temporary, configPath());
    } finally { await fs.rm(temporary, { force: true }); }
    cached = next;
    return structuredClone(next);
  });
}

export async function readObsArtwork(id: unknown): Promise<Buffer> {
  if (typeof id !== 'string' || (!(obsArtwork as readonly string[]).includes(id) && !customPattern.test(id))) throw new Error('Invalid OBS artwork.');
  const file = customPattern.test(id) ? path.join(directory(), 'artwork', `${id}.png`) :
    path.join(__dirname, '..', '..', 'dist', 'obs-artwork', `${id}.png`);
  const data = await fs.readFile(file);
  if (!data.length || data.length > maxImageBytes) throw new Error('The OBS artwork is unavailable or too large.');
  return data;
}

export async function importObsArtwork(window: BrowserWindow): Promise<{ id: string; name: string; dataUrl: string } | null> {
  const selected = await dialog.showOpenDialog(window, { title: 'Choose OBS artwork', properties: ['openFile'],
    filters: [{ name: 'PNG image', extensions: ['png'] }] });
  if (selected.canceled || selected.filePaths.length === 0) return null;
  const file = selected.filePaths[0];
  const handle = await fs.open(file, 'r');
  let bytes: Buffer;
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 8 || stat.size > maxImageBytes) throw new Error('Choose a PNG image of at most 16 MB.');
    bytes = await handle.readFile();
  } finally { await handle.close(); }
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') throw new Error('The selected file is not a PNG image.');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  if (!width || !height || width > 4096 || height > 4096 || width * height > 16_777_216) throw new Error('The PNG exceeds 4096 × 4096 pixels.');
  const image = nativeImage.createFromBuffer(bytes);
  const size = image.getSize();
  if (image.isEmpty() || size.width > 4096 || size.height > 4096 || size.width * size.height > 16_777_216) throw new Error('The PNG cannot be decoded or exceeds 4096 × 4096 pixels.');
  const id = `custom-${randomUUID()}`;
  const folder = path.join(directory(), 'artwork');
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, `${id}.png`), bytes, { flag: 'wx' });
  return { id, name: path.basename(file).slice(0, 255), dataUrl: `data:image/png;base64,${bytes.toString('base64')}` };
}
