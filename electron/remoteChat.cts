import { randomUUID } from 'node:crypto';
import { chatText } from '../shared/remoteChat';
import type { RemoteChatMessage, RemoteChatState } from '../shared/remoteChat';
import type { RemoteDevice } from '../shared/display';

// Messages stay in memory only: closing Presenter or choosing Clear removes them.
const keep = 200;
const onlineFor = 10_000;
const burst = { count: 8, window: 10_000 };
let session = randomUUID();
let nextId = 1;
let messages: (RemoteChatMessage & { deviceId: string | null })[] = [];
let notify: () => void = () => {};
const online = new Map<string, { name: string; seen: number }>();
const recent = new Map<string, number[]>();

export class ChatBusyError extends Error {}

export function onChatChange(callback: () => void): void { notify = callback; }

export function chatState(running: boolean): RemoteChatState {
  const now = Date.now();
  for (const [id, entry] of online) if (now - entry.seen > onlineFor) online.delete(id);
  return { session, running, online: running ? [...online.values()].map((entry) => entry.name) : [],
    messages: messages.map(({ id, from, name, text, time }) => ({ id, from, name, text, time })) };
}

function add(from: RemoteChatMessage['from'], name: string, text: string, deviceId: string | null): void {
  messages = [...messages, { id: nextId++, from, name, text, time: Date.now(), deviceId }].slice(-keep);
  notify();
}

export function sendFromPresenter(value: unknown): void { add('presenter', 'Presenter', chatText(value), null); }

export function sendFromPhone(device: RemoteDevice, value: unknown): void {
  const text = chatText(value);
  const now = Date.now();
  const times = (recent.get(device.id) ?? []).filter((time) => now - time < burst.window);
  if (times.length >= burst.count) throw new ChatBusyError('Too many messages. Wait a few seconds and try again.');
  recent.set(device.id, [...times, now]);
  add('phone', device.name, text, device.id);
}

export function chatForPhone(device: RemoteDevice, knownSession: string, after: number) {
  const isNew = !online.has(device.id);
  online.set(device.id, { name: device.name, seen: Date.now() });
  if (isNew) notify();
  const from = knownSession === session ? after : 0;
  return { session, messages: messages.filter((item) => item.id > from).map(({ id, from: sender, name, text, time, deviceId }) =>
    ({ id, from: sender, name, text, time, mine: deviceId === device.id })) };
}

export function clearChat(): void {
  session = randomUUID(); nextId = 1; messages = [];
  notify();
}

export function phonesDisconnected(): void { online.clear(); recent.clear(); notify(); }
