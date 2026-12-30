export interface ChatDevice {
  id: string;
  name: string;
  active: boolean;
  remoteId: string | null;
  online: boolean;
}

export interface ChatMessage {
  id: number;
  from: string;
  name: string;
  text: string;
  time: number;
}

export interface ChatGroup {
  id: string;
  name: string;
  members: string[];
  messages: ChatMessage[];
}

export interface ChatStatus {
  configured: boolean;
  running: boolean;
  address: string | null;
  url: string | null;
  addresses: string[];
  pending: { id: string; name: string }[];
  devices: ChatDevice[];
  groups: ChatGroup[];
  session: string;
  error: string | null;
}

export interface PhoneChatGroup {
  id: string;
  name: string;
  messages: (ChatMessage & { mine: boolean })[];
}

export interface PhoneChatState {
  session: string;
  groups: PhoneChatGroup[];
}

export const chatTextLimit = 500;

export function chatText(value: unknown): string {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (!text) throw new Error('Type a message first.');
  if (text.length > chatTextLimit) throw new Error(`Keep messages to ${chatTextLimit} characters.`);
  if (/[\u0000-\u001f\u007f]/.test(text)) throw new Error('This message contains characters that cannot be sent.');
  return text;
}
