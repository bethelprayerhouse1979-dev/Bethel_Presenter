export interface RemoteChatMessage {
  id: number;
  from: 'presenter' | 'phone';
  name: string;
  text: string;
  time: number;
}
export interface RemoteChatState {
  session: string;
  running: boolean;
  online: string[];
  messages: RemoteChatMessage[];
}
export const chatTextLimit = 500;

export function chatText(value: unknown): string {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (!text) throw new Error('Type a message first.');
  if (text.length > chatTextLimit) throw new Error(`Keep messages to ${chatTextLimit} characters.`);
  if (/[\u0000-\u001f\u007f]/.test(text)) throw new Error('This message contains characters that cannot be sent.');
  return text;
}
