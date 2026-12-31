import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChatMessage, ChatStatus } from '../shared/chat';
import type { RemoteStatus } from '../shared/display';
import { RemoteQr } from './RemoteQr';
import './chat.css';

const addressKey = 'bethel-presenter-chat-address';
const message = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason))
  .replace(/^Error invoking remote method '[^']+': (?:[A-Za-z]*Error: )?/, '');

export function useChat() {
  const [status, setStatus] = useState<ChatStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++request.current;
    try {
      const next = await window.presenter.getChatStatus();
      if (id === request.current) setStatus(next);
    } catch (reason) {
      if (id === request.current) { setStatus(null); setError(`Could not load Chat: ${message(reason)}`); }
    }
  }, []);
  useEffect(() => {
    const unsubscribe = window.presenter.onChatChanged(() => void refresh());
    const timer = window.setInterval(() => void refresh(), 5000);
    void refresh();
    return () => { request.current++; unsubscribe(); window.clearInterval(timer); };
  }, [refresh]);
  const run = useCallback(async (action: () => Promise<ChatStatus>) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(true); setError('');
    try {
      const next = await action();
      request.current++; setStatus(next);
      return true;
    } catch (reason) { setError(message(reason)); return false; }
    finally { busyRef.current = false; setBusy(false); }
  }, []);
  return { status, error, setError, busy, run };
}
export type ChatControl = ReturnType<typeof useChat>;

export function UserManagement({ chat, remote, remoteRefresh, openRemote }: {
  chat: ChatControl; remote: RemoteStatus | null; remoteRefresh: () => void; openRemote: () => void;
}) {
  const { status, busy, run, error, setError } = chat;
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [groupName, setGroupName] = useState('');
  const [member, setMember] = useState('');
  const [remoteBusy, setRemoteBusy] = useState(false);
  const [remoteError, setRemoteError] = useState('');
  const [qr, setQr] = useState(false);
  const approved = status?.devices.filter((device) => device.active) ?? [];
  const usableAddress = Boolean(address && status?.addresses.includes(address));
  useEffect(() => {
    try { setAddress(localStorage.getItem(addressKey) ?? ''); }
    catch { setError('Could not load the saved Chat address. Choose an address before starting Chat.'); }
  }, [setError]);
  async function remoteAction(action: () => Promise<RemoteStatus>) {
    if (remoteBusy) return;
    setRemoteBusy(true); setRemoteError('');
    try { await action(); remoteRefresh(); }
    catch (reason) { setRemoteError(message(reason)); }
    finally { setRemoteBusy(false); }
  }
  function chooseAddress(value: string) {
    setAddress(value);
    try { if (value) localStorage.setItem(addressKey, value); else localStorage.removeItem(addressKey); }
    catch { setError('The address was selected for this session but could not be saved.'); }
  }
  async function toggle() {
    if (!status) return;
    if (!status.running && !status.configured && !code) { setError('Type a chat code first. It must be different from the Remote code.'); return; }
    if (!status.running && !usableAddress) { setError('Choose an available network address first.'); return; }
    // A first code that was typed but not saved is saved here, so nothing is silently ignored.
    if (!status.running && !status.configured) {
      if (!await run(() => window.presenter.saveChatCode(code))) return;
      setCode('');
    }
    await run(() => status.running ? window.presenter.stopChat() : window.presenter.startChat(address));
  }
  return <section className="chat-management" tabIndex={0} aria-label="User Management">
    <header><p className="eyebrow">PRESENTER · ACCESS</p><h1>User Management</h1>
      <p className="muted">Remote View, Remote Control and Chat are separate permissions. Linking does not grant another permission.</p></header>
    {(remoteError || remote?.error) && <p className="error" role="alert">{remoteError || remote?.error}</p>}
    <div className="chat-management-grid">
      <section className="panel chat-manage-panel"><div className="panel-header"><div><h2>Chat</h2><p className="muted">{status ? status.running ? 'On' : 'Off' : 'Status unavailable'}</p></div>
        <button className="button button-primary compact" disabled={!status || busy} onClick={() => void toggle()}>{status?.running ? 'Turn Chat off' : 'Turn Chat on'}</button></div>
        <p className="muted">Turning Chat off keeps groups and current-session messages. Closing Presenter clears messages.</p>
        <label className="select-label">Network address<select value={usableAddress ? address : ''} disabled={busy || status?.running} onChange={(event) => chooseAddress(event.target.value)}>
          <option value="">Choose address…</option>{status?.addresses.map((item) => <option value={item} key={item}>{item}{item === '127.0.0.1' ? ' · this PC only' : ''}</option>)}</select></label>
        <form className="chat-inline-form" onSubmit={(event) => {
          event.preventDefault();
          if (status?.configured && !window.confirm('Changing the chat code revokes all Chat approvals. Devices must request access again and be added to groups again. Continue?')) return;
          void run(() => window.presenter.saveChatCode(code)).then((ok) => { if (ok) setCode(''); });
        }}>
          <label>Separate chat code<input type="password" autoComplete="new-password" value={code} minLength={4} maxLength={128} required onChange={(event) => setCode(event.target.value)} placeholder={status?.configured ? 'Enter a new code' : 'Choose a code'} /></label>
          <button type="submit" className="button button-outline compact" disabled={busy}>{status?.configured ? 'Change code' : 'Save code'}</button>
        </form>
        {(error || status?.error) && <p className="error" role="alert">{error || status?.error}</p>}
        {status && !status.configured && <p className="muted">At least 4 characters, and different from the Remote code. Turning Chat on also saves it.</p>}
        {status?.url && <div><p className="chat-url">{status.url}</p><div className="actions">
          <button className="button button-outline compact" onClick={() => void navigator.clipboard.writeText(status.url!).catch(() => setError('Could not copy the chat address.'))}>Copy link</button>
          {status.address !== '127.0.0.1' && <button className="button button-outline compact" onClick={() => setQr(!qr)} aria-expanded={qr}>QR code</button>}</div>
          {qr && <><RemoteQr url={status.url} compact kind="chat" /><p className="muted">Scan, enter the Chat code, then approve the request here.</p></>}
          {status.address === '127.0.0.1' && <p className="warning">This address works only on this computer.</p>}</div>}
        <p className="warning">Chat uses unencrypted local HTTP. Use a restricted staff-only network. There are no background push notifications.</p>
      </section>
      <section className="panel chat-manage-panel"><div className="panel-header"><h2>Remote access</h2>
        <button className="button button-outline compact" onClick={openRemote}>Remote settings</button></div>
        <p className="muted">{remote ? remote.running ? 'Remote on' : 'Remote off' : 'Status unavailable'} · stopping Remote can disconnect OBS browser sources and Projector Mirror.</p>
        <h3>Requests ({remote?.pending.length ?? 0})</h3>
        {remote?.pending.map((item) => <div className="chat-row" key={item.id}><strong>{item.name}</strong><div className="actions">
          <button className="button button-outline compact" disabled={remoteBusy} onClick={() => void remoteAction(() => window.presenter.approveRemoteRequest(item.id, 'view'))}>View</button>
          <button className="button button-outline compact" disabled={remoteBusy} onClick={() => void remoteAction(() => window.presenter.approveRemoteRequest(item.id, 'control'))}>Control</button>
          <button className="button button-outline compact" disabled={remoteBusy} onClick={() => void remoteAction(() => window.presenter.denyRemoteRequest(item.id))}>Deny</button></div></div>)}
        <h3>Approved Remote devices</h3>
        {remote?.devices.map((item) => {
          const linked = status?.devices.find((device) => device.active && device.remoteId === item.id);
          return <div className="chat-row" key={item.id}><span><strong>{item.name}</strong><small>{item.role === 'control' ? 'Control' : 'View'}{linked ? ` · Chat linked as ${linked.name}` : ' · Chat not linked'}</small></span>
            <button className="button button-outline compact" disabled={remoteBusy} onClick={() => {
              if (window.confirm(`Revoke Remote access for ${item.name}? Chat access is unchanged.`)) void remoteAction(() => window.presenter.revokeRemoteDevice(item.id));
            }}>Revoke Remote</button></div>;
        })}
      </section>
      <section className="panel chat-manage-panel"><h2>Chat devices</h2><p className="muted">Online means a recent page poll, not that someone is reading. Drag an approved device to a group, or use Add.</p>
        <h3>Requests ({status?.pending.length ?? 0})</h3>
        {status?.pending.map((item) => <div className="chat-row" key={item.id}><strong>{item.name}</strong><div className="actions">
          <button className="button button-outline compact" disabled={busy} onClick={() => void run(() => window.presenter.approveChatRequest(item.id))}>Approve Chat</button>
          <button className="button button-outline compact" disabled={busy} onClick={() => void run(() => window.presenter.denyChatRequest(item.id))}>Deny</button></div></div>)}
        <h3>Remembered devices</h3>
        {status?.devices.map((item) => {
          const linked = item.remoteId && remote?.devices.find((device) => device.id === item.remoteId);
          return <div className="chat-row" key={item.id} draggable={item.active} onDragStart={(event) => event.dataTransfer.setData('text/plain', item.id)}>
            <span><strong>{item.name}</strong><small>{item.active ? item.online ? 'Chat · online' : 'Chat · offline' : 'Chat revoked'}{linked ? ` · linked to ${linked.role} Remote` : ''}</small></span>
            {item.active ? <button className="button button-outline compact" disabled={busy} onClick={() => {
              if (window.confirm(`Revoke Chat access for ${item.name}? Remote access is unchanged.`)) void run(() => window.presenter.revokeChatDevice(item.id));
            }}>Revoke Chat</button> : <button className="button button-outline compact" disabled={busy} onClick={() => {
              if (window.confirm(`Forget the revoked Chat device ${item.name}? Remove it from all groups first.`)) void run(() => window.presenter.removeInactiveChatDevice(item.id));
            }}>Forget</button>}</div>;
        })}
      </section>
      <section className="panel chat-manage-panel"><h2>Groups</h2><p className="muted">Presenter is always a member. Add at least one approved Chat device. New members see only messages sent after joining.</p>
        <form className="chat-group-create" onSubmit={(event) => {
          event.preventDefault(); void run(() => window.presenter.createChatGroup(groupName, member)).then((ok) => { if (ok) { setGroupName(''); setMember(''); } });
        }}>
          <label>Group name<input value={groupName} onChange={(event) => setGroupName(event.target.value)} maxLength={60} required /></label>
          <label>First member<select value={member} onChange={(event) => setMember(event.target.value)} required><option value="">Choose device…</option>{approved.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <button className="button button-primary compact" disabled={busy || !approved.length}>Create group</button>
        </form>
        {status?.groups.map((group) => <div className="chat-group-management" key={group.id} onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
          event.preventDefault(); const id = event.dataTransfer.getData('text/plain');
          if (id) void run(() => window.presenter.changeChatMember(group.id, id, true));
        }}><div className="chat-row"><strong>{group.name}</strong><button className="button button-outline compact" disabled={busy} onClick={() => {
          if (window.confirm(`Delete ${group.name} and its current messages? This cannot be undone.`)) void run(() => window.presenter.deleteChatGroup(group.id));
        }}>Delete group</button></div>
          {group.members.map((id) => {
            const device = status.devices.find((item) => item.id === id);
            return <div className="chat-row" key={id}><span>{device?.name ?? 'Unknown device'}{device && !device.active ? ' · revoked' : ''}</span>
              <button className="button button-outline compact" disabled={busy} onClick={() => void run(() => window.presenter.changeChatMember(group.id, id, false))}>Remove</button></div>;
          })}
          <label className="chat-add-member">Add member<select value="" disabled={busy} onChange={(event) => {
            if (event.target.value) void run(() => window.presenter.changeChatMember(group.id, event.target.value, true));
          }}><option value="">Choose device…</option>{approved.filter((item) => !group.members.includes(item.id)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        </div>)}
      </section>
    </div>
  </section>;
}

function Messages({ messages }: { messages: ChatMessage[] }) {
  const element = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  useLayoutEffect(() => {
    if (element.current && nearBottom.current) element.current.scrollTop = element.current.scrollHeight;
  }, [messages]);
  return <div ref={element} className="chat-window-messages" aria-live="polite" onScroll={(event) => {
    const node = event.currentTarget;
    nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 60;
  }}>{messages.map((item) => <div className={item.from === 'presenter' ? 'chat-mine' : ''} key={item.id}>
    <small>{item.name} · {new Date(item.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small><p>{item.text}</p></div>)}</div>;
}

export function FloatingChat({ chat, obsOpen, list, setList, toggle, manage }: {
  chat: ChatControl; obsOpen: boolean; list: boolean; setList: (open: boolean) => void; toggle: () => void; manage: () => void;
}) {
  const { status, busy, error, run } = chat;
  const [open, setOpen] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [read, setRead] = useState<Record<string, number>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [toast, setToast] = useState('');
  const previous = useRef<Record<string, number> | null>(null);
  const listBox = useRef<HTMLDivElement>(null);
  useEffect(() => { if (list) listBox.current?.focus({ preventScroll: true }); }, [list]);
  useEffect(() => { if (obsOpen) { setOpen([]); setList(false); } }, [obsOpen, setList]);
  useEffect(() => {
    if (!status) return;
    const next: Record<string, number> = {};
    for (const group of status.groups) {
      const last = group.messages[group.messages.length - 1];
      next[group.id] = last?.id ?? 0;
      if (previous.current && last && last.from !== 'presenter' && last.id > (previous.current[group.id] ?? 0) &&
          (!open.includes(group.id) || document.hidden || !document.hasFocus())) setToast(`${group.name}: ${last.name} sent a message`);
    }
    previous.current = next;
    setRead((old) => {
      const updated = { ...old };
      if (!document.hidden && document.hasFocus()) for (const id of open) if (next[id]) updated[id] = next[id];
      return updated;
    });
  }, [status, open]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 8000);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const groups = status?.groups ?? [];
  function openGroup(id: string) {
    setOpen((old) => [...old.filter((item) => item !== id), id].slice(-2));
    setRecent((old) => [...old.filter((item) => item !== id), id].slice(-4));
    const group = groups.find((item) => item.id === id);
    if (group) setRead((old) => ({ ...old, [id]: group.messages[group.messages.length - 1]?.id ?? 0 }));
    setList(false); setToast('');
  }
  const unread = (id: string) => groups.find((group) => group.id === id)?.messages.filter((item) => item.from !== 'presenter' && item.id > (read[id] ?? 0)).length ?? 0;
  const total = groups.reduce((sum, group) => sum + unread(group.id), 0);
  return <aside className="floating-chat" aria-label="Group chats">
    {toast && <button className="chat-toast" onClick={() => { setList(true); setToast(''); }}>{toast} · Open chats</button>}
    {list && <div className="chat-list" ref={listBox} role="region" aria-label="Chat box" tabIndex={-1}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); setList(false); } }}><div className="chat-window-head"><strong>Chats</strong><button onClick={() => setList(false)} aria-label="Close chat list">×</button></div>
      <div className="chat-list-state"><span role="status">{!status ? 'Chat status unavailable' : status.running ? 'Chat is on' : status.configured ? 'Chat is off' : 'Chat is not set up yet'}</span>
        <button type="button" className="button button-outline compact" disabled={!status || busy} onClick={toggle}>
          {status?.running ? 'Turn Chat off' : status && !status.configured ? 'Set up Chat' : 'Turn Chat on'}</button></div>
      {(error || status?.error) && <p className="error" role="alert">{error || status?.error}</p>}
      {status && !groups.length && <p className="muted">{status.configured ? 'No groups yet. Approve a phone, then create a group in User Management.'
        : 'Choose a chat code and a network address first. Then approve phones and create a group.'}</p>}
      {groups.map((group) => <button className="chat-list-item" key={group.id} onClick={() => openGroup(group.id)}><span>{group.name}</span>{unread(group.id) > 0 && <b>{unread(group.id)}</b>}</button>)}
      <button type="button" className="chat-list-manage" onClick={manage}>User Management</button></div>}
    <div className="chat-windows">{open.map((id) => {
      const group = groups.find((item) => item.id === id);
      if (!group || !status) return null;
      return <section className="chat-window" key={id} aria-label={`${group.name} chat`}><div className="chat-window-head"><strong>{group.name}</strong>
        <button aria-label={`Minimize ${group.name}`} onClick={() => setOpen((old) => old.filter((item) => item !== id))}>—</button></div>
        <Messages messages={group.messages} />
        {error && <p className="error" role="alert">{error}</p>}
        {!status.running && <p className="muted">Chat is off. Messages remain until Presenter closes.</p>}
        <form onSubmit={(event) => {
          event.preventDefault(); const value = drafts[id] ?? '';
          void run(() => window.presenter.sendChat(id, value)).then((ok) => { if (ok) setDrafts((old) => old[id] === value ? { ...old, [id]: '' } : old); });
        }}><input aria-label={`Message ${group.name}`} value={drafts[id] ?? ''} maxLength={500} onChange={(event) => setDrafts((old) => ({ ...old, [id]: event.target.value }))} placeholder="Message" />
          <button disabled={busy || !status.running || !(drafts[id] ?? '').trim()}>Send</button></form>
      </section>;
    })}</div>
    <div className="chat-dock">{groups.filter((group) => recent.includes(group.id)).map((group) => <button key={group.id} onClick={() => openGroup(group.id)} aria-label={`Open ${group.name} chat${unread(group.id) ? `, ${unread(group.id)} unread` : ''}`}>
      {group.name}{unread(group.id) > 0 && <b>{unread(group.id)}</b>}</button>)}
      <button type="button" className="chat-icon" title="Chats" onClick={() => setList(!list)} aria-expanded={list} aria-label={`Chats${total ? `, ${total} unread` : ''}`}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v12H9l-5 3V5zm4 4h8m-8 4h5" /></svg>{total > 0 && <b>{total > 99 ? '99+' : total}</b>}</button></div>
  </aside>;
}
