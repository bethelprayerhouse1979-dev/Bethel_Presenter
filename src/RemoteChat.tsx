import { useEffect, useRef, useState } from 'react';
import { chatTextLimit } from '../shared/remoteChat';
import type { RemoteChatState } from '../shared/remoteChat';
import './remote-chat.css';

const quickReplies = ['OK', 'Please wait', 'Ready', 'Go ahead'];
const clock = (time: number) => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function RemoteChat({ open, setOpen, stageOpen }: { open: boolean; setOpen: (open: boolean) => void; stageOpen: boolean }) {
  const [state, setState] = useState<RemoteChatState | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [read, setRead] = useState({ session: '', id: 0 });
  const [toastId, setToastId] = useState(0);
  const sending = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    let active = true;
    const refresh = () => { window.presenter.getRemoteChat().then((next) => { if (active) setState(next); })
      .catch((reason: unknown) => { if (active) setError(`Chat could not be loaded: ${String(reason)}`); }); };
    const stopChat = window.presenter.onRemoteChatChanged((next) => { if (active) setState(next); });
    const stopRemote = window.presenter.onRemoteChanged(refresh);
    refresh();
    // A phone that goes quiet sends nothing, so the connected list is checked while it is on screen.
    const timer = open ? window.setInterval(refresh, 5000) : undefined;
    return () => { active = false; stopChat(); stopRemote(); window.clearInterval(timer); };
  }, [open]);

  const messages = state?.messages ?? [];
  const last = messages[messages.length - 1]?.id ?? 0;
  const seen = state && read.session === state.session ? read.id : 0;
  const unread = messages.filter((item) => item.from === 'phone' && item.id > seen);
  const newest = unread[unread.length - 1];

  useEffect(() => {
    if (!open || !state) return;
    setRead({ session: state.session, id: last });
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [open, last, state?.session]);
  useEffect(() => {
    if (!newest || open) { setToastId(0); return; }
    setToastId(newest.id);
    const timer = window.setTimeout(() => setToastId(0), 12_000);
    return () => window.clearTimeout(timer);
  }, [newest?.id, open]);

  if (!state || (!open && !state.running && !messages.length)) return null;

  function show() { setOpen(true); requestAnimationFrame(() => input.current?.focus({ preventScroll: true })); }
  function close() { setOpen(false); requestAnimationFrame(() => handle.current?.focus({ preventScroll: true })); }
  async function send(text: string, typed: boolean) {
    if (sending.current || !text.trim()) return;
    sending.current = true; setError('');
    try { await window.presenter.sendRemoteChat(text); if (typed) setDraft((current) => current === text ? '' : current); }
    catch (reason) { setError((reason instanceof Error ? reason.message : String(reason)).replace(/^Error invoking remote method '[^']+': (?:[A-Za-z]*Error: )?/, '')); }
    finally { sending.current = false; }
  }

  const toast = newest && toastId === newest.id ? newest : null;
  return <>
    {!open && <button type="button" ref={handle} className={`chat-handle${unread.length ? ' has-unread' : ''}`} onClick={show}
      aria-label={`Phone chat${unread.length ? `, ${unread.length} unread` : ''}`}><span aria-hidden="true">{unread.length ? `CHAT ${unread.length}` : 'CHAT'}</span></button>}
    <div role="status" className="chat-toast-region">{!open && toast && <button type="button" className={`chat-toast${stageOpen ? ' beside-stage' : ''}`} onClick={show}><strong>{toast.name}</strong>{toast.text}</button>}</div>
    {open && <section className="chat-panel" aria-labelledby="chat-title" onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); close(); } }}>
      <div className="panel-header"><h2 id="chat-title">Phone chat</h2><button type="button" className="icon-button" aria-label="Close phone chat" onClick={close}>×</button></div>
      <p className="chat-online" role="status">{!state.running ? 'Remote is off. Start it to send messages.'
        : state.online.length ? `Connected: ${state.online.join(', ')}` : 'No approved phone has the remote open right now.'}</p>
      <ol ref={list} className="chat-messages" aria-label="Messages" tabIndex={0}>
        {messages.map((item) => <li key={item.id} className={item.from === 'presenter' ? 'is-mine' : ''}><small>{item.from === 'presenter' ? 'You' : item.name} · {clock(item.time)}</small><p>{item.text}</p></li>)}
        {!messages.length && <li className="chat-empty">Every approved phone can read and answer here.</li>}
      </ol>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="chat-quick" role="group" aria-label="Quick replies">{quickReplies.map((text) =>
        <button type="button" key={text} disabled={!state.running} onClick={() => void send(text, false)}>{text}</button>)}</div>
      <form onSubmit={(event) => { event.preventDefault(); void send(draft, true); }}>
        <input ref={input} value={draft} maxLength={chatTextLimit} autoComplete="off" aria-label="Message to phones" placeholder="Message" onChange={(event) => setDraft(event.target.value)} />
        <button type="submit" className="button button-primary compact" disabled={!state.running}>Send</button></form>
      {messages.length > 0 && <button type="button" className="chat-clear" onClick={() => {
        if (window.confirm('Clear this chat on the PC and every phone?')) void window.presenter.clearRemoteChat().catch((reason: unknown) => setError(String(reason)));
      }}>Clear chat</button>}
    </section>}
  </>;
}
