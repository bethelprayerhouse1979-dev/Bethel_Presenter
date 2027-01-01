import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import fs = require('node:fs/promises');
import path = require('node:path');
import { renameWithRetry } from './atomicRename.cjs';
import { parseServiceItems } from '../shared/serviceOrder';
import type { ServiceOrder } from '../shared/serviceOrder';

const file = () => path.join(app.getPath('userData'), 'service-order.json');
let order: ServiceOrder | null = null;
let queue: Promise<void> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

async function load(): Promise<ServiceOrder> {
  if (order) return order;
  let contents: string;
  try { contents = await fs.readFile(file(), 'utf8'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('The service order could not be read. Nothing was changed.', { cause: error });
    order = { version: 1, revision: 0, items: [], current: null, notice: null };
    return order;
  }
  try {
    const value = JSON.parse(contents) as Record<string, unknown>;
    if (value.version !== 1 || typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision) || value.revision < 0) throw new Error('Unsupported service order.');
    const items = parseServiceItems(value.items);
    order = { version: 1, revision: value.revision, items, current: items.find((item) => item.id === value.current)?.id ?? null, notice: null };
  } catch {
    // Kept beside the new one, so a damaged or newer file is never lost.
    const aside = `service-order.unreadable-${Date.now()}.json`;
    await renameWithRetry(file(), path.join(path.dirname(file()), aside));
    order = { version: 1, revision: 0, items: [], current: null, notice: `The saved service order could not be read. It was kept as ${aside} and a new one was started.` };
  }
  return order;
}

async function save(next: ServiceOrder): Promise<ServiceOrder> {
  const temporary = `${file()}.${randomUUID()}.tmp`;
  try {
    const handle = await fs.open(temporary, 'wx');
    try {
      await handle.writeFile(JSON.stringify({ version: 1, revision: next.revision, items: next.items, current: next.current }), 'utf8');
      await handle.sync();
    } finally { await handle.close(); }
    await renameWithRetry(temporary, file());
  } finally { await fs.rm(temporary, { force: true }); }
  order = next;
  return structuredClone(next);
}

export function getServiceOrder(): Promise<ServiceOrder> {
  return enqueue(async () => structuredClone(await load()));
}

export function updateServiceOrder(value: unknown, revision: unknown): Promise<ServiceOrder> {
  return enqueue(async () => {
    const previous = await load();
    if (revision !== previous.revision) throw new Error('The service order changed. Review it and try again.');
    const items = parseServiceItems(value);
    const kept = new Set(items.map((item) => item.id));
    // If the current item is removed, Next continues from the closest earlier item that is left.
    const at = previous.items.findIndex((item) => item.id === previous.current);
    const current = previous.items.slice(0, at + 1).reverse().find((item) => kept.has(item.id))?.id ?? null;
    return save({ version: 1, revision: previous.revision + 1, items, current, notice: null });
  });
}

export function setServicePosition(id: string | null): Promise<ServiceOrder> {
  return enqueue(async () => {
    const previous = await load();
    if (id !== null && !previous.items.some((item) => item.id === id)) throw new Error('That item is no longer in the service order.');
    return previous.current === id ? structuredClone(previous) : save({ ...previous, current: id });
  });
}
