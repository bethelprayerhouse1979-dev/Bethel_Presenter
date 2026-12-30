import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { RemoteStatus } from '../shared/display';
import { RemoteQr } from './RemoteQr';
import { remoteAddressKey } from './remoteAddress';
import { connectionLabels, useObsControl } from './useObsControl';
import bibleArt from './assets/home/bible.webp';
import consoleArt from './assets/home/console.webp';
import knobArt from './assets/home/knob.webp';
import mediaArt from './assets/home/media.webp';
import monitorArt from './assets/home/monitor.webp';
import notesArt from './assets/home/notes.webp';
import phoneArt from './assets/home/phone.webp';
import songsArt from './assets/home/songs.webp';
import stageArt from './assets/home/stage.webp';
import vineArt from './assets/home/vine.webp';
import './home.css';

// Each icon is drawn in parts so home.css can move them.
const icons = {
  bible: <><path pathLength={1} d="M12 6.5C9.6 4.9 6.6 4.6 2.5 5v13.5c4.1-.4 7.1 0 9.5 1.5m0-13.5c2.4-1.6 5.4-1.9 9.5-1.5v13.5c-4.1-.4-7.1 0-9.5 1.5m0-13.5V20" />
    <g className="icon-page"><path pathLength={1} d="M12 6.5c2.4-1.6 5.4-1.9 9.5-1.5v13.5c-4.1-.4-7.1 0-9.5 1.5" /></g></>,
  songs: <g className="icon-notes"><path pathLength={1} d="M9 17.5V6l11-2.5v11.4M9 9.4l11-2.5" /><ellipse pathLength={1} cx="6.3" cy="17.8" rx="2.8" ry="2.3" /><ellipse pathLength={1} cx="17.3" cy="15.2" rx="2.8" ry="2.3" /></g>,
  announcements: <><g className="icon-horn"><path pathLength={1} d="M3 10v4.5h3.2L14.5 19V5.5L6.2 10H3Zm3.7 4.7L8.2 20h2.6l-1.2-3.6" /></g>
    <g className="icon-wave"><path pathLength={1} d="M17.5 9.5a4 4 0 0 1 0 5.5" /></g><g className="icon-wave icon-wave-2"><path pathLength={1} d="M20 6.5l1.5-1M21 12.2h1.5M20 18l1.5 1" /></g></>,
  media: <><rect pathLength={1} x="2.5" y="4.5" width="19" height="15" rx="2.5" /><g className="icon-play"><path pathLength={1} d="m10 9 5 3-5 3V9Z" /></g></>,
  stage: <><rect pathLength={1} x="2.5" y="3.5" width="19" height="13.5" rx="2" /><path pathLength={1} d="M12 17v4m-4 0h8" /><g className="icon-line"><path pathLength={1} d="M6.5 8.3h11" /></g><g className="icon-line icon-line-2"><path pathLength={1} d="M8.5 12.2h7" /></g></>,
  remote: <g className="icon-phone"><rect pathLength={1} x="6" y="2" width="12" height="20" rx="2.5" /><path pathLength={1} d="M10.5 18.8h3" /></g>,
  obs: <><g className="icon-core"><circle pathLength={1} cx="12" cy="12" r="2" /></g><g className="icon-wave"><path pathLength={1} d="M8.2 15.8a5.4 5.4 0 0 1 0-7.6m7.6 0a5.4 5.4 0 0 1 0 7.6" /></g>
    <g className="icon-wave icon-wave-2"><path pathLength={1} d="M5 19A9.9 9.9 0 0 1 5 5m14 0a9.9 9.9 0 0 1 0 14" /></g></>,
  overlays: <><g className="icon-layer-top"><path pathLength={1} d="m12 2.5 9.5 5-9.5 5-9.5-5 9.5-5Z" /></g><path pathLength={1} d="m2.5 12 9.5 5 9.5-5" /><g className="icon-layer-bottom"><path pathLength={1} d="m2.5 16.5 9.5 5 9.5-5" /></g></>,
  chat: <><path pathLength={1} d="M4.5 3.5h15a2 2 0 0 1 2 2v9.5a2 2 0 0 1-2 2H11L6 21v-4H4.5a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2Z" />
    <g className="icon-dot"><path pathLength={1} d="M8 10.3h.01" /></g><g className="icon-dot icon-dot-2"><path pathLength={1} d="M12 10.3h.01" /></g><g className="icon-dot icon-dot-3"><path pathLength={1} d="M16 10.3h.01" /></g></>,
  users: <><g className="icon-person"><circle pathLength={1} cx="9" cy="8" r="3.7" /><path pathLength={1} d="M2 20c0-4 2.8-6.3 7-6.3s7 2.3 7 6.3H2Z" /></g>
    <g className="icon-friend"><path pathLength={1} d="M15.5 4.6a3.7 3.7 0 0 1 0 6.8M18.3 14.6c2.3.8 3.7 2.7 3.7 5.4" /></g></>,
  settings: <g className="icon-gear"><circle pathLength={1} cx="12" cy="12" r="3.2" /><path pathLength={1} d="M10.2 2.5h3.6l.6 2.7 1.7.9 2.6-.9 1.8 3.1-2 1.9v1.9l2 1.9-1.8 3.1-2.6-.9-1.7.9-.6 2.7h-3.6l-.6-2.7-1.7-.9-2.6.9-1.8-3.1 2-1.9v-1.9l-2-1.9 1.8-3.1 2.6.9 1.7-.9.6-2.7Z" transform="translate(0 .85)" /></g>,
};

function ChatArt() {
  const id = useId();
  return <svg className="home-object home-object-chat" viewBox="0 0 130 92" aria-hidden="true">
    <defs><linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#d98d9b" /><stop offset="1" stopColor="#a34a66" /></linearGradient>
      <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fbe0cb" /><stop offset="1" stopColor="#e9b89f" /></linearGradient></defs>
    <path fill={`url(#${id}a)`} d="M42 7 118 1q8-.5 8.5 7l1.5 37q.3 8-7.5 8.600l-9 .7 2 13-14-12-55 4.200q-8 .6-8.5-7L34 16q-.2-8.3 8-9Z" />
    <path stroke="#fff" strokeOpacity=".8" strokeWidth="3" strokeLinecap="round" d="m52 25 56-4.300M53 39l38-3" />
    <path fill={`url(#${id}b)`} d="m9 49 47-3q6-.3 6.3 5.500L63 70q.3 6-5.8 6.400L23 79 12 90l1-10.5-3-.200q-6-.3-6.3-6L3 55.500Q2.7 49.5 9 49Z" />
    <path stroke="#a4604f" strokeOpacity=".6" strokeWidth="2.5" strokeLinecap="round" d="m15 59 34-2.200M15.5 67.5 38 66" />
  </svg>;
}

function DevicesArt() {
  const id = useId();
  return <svg className="home-object home-object-devices" viewBox="0 0 150 104" aria-hidden="true">
    <defs><linearGradient id={`${id}a`} x1="0" y1="1" x2="1" y2="0"><stop stopColor="#55182f" /><stop offset=".5" stopColor="#a03c50" /><stop offset="1" stopColor="#6d2440" /></linearGradient>
      <linearGradient id={`${id}b`} x1="0" y1="1" x2="1" y2="0"><stop stopColor="#8d2f43" /><stop offset="1" stopColor="#f0906a" /></linearGradient></defs>
    <path fill="#2a1418" stroke="#d6a56b" strokeWidth="1.5" d="m67 14 74-11q6-.7 5.6 5l-6 86q-.5 6-6.5 6L56 99q-6 0-5-6L62 19q.7-4.4 5-5Z" />
    <path fill={`url(#${id}a)`} d="m68.5 19.5 71-10.5-6 85.500L57 93.500l11.5-74Z" />
    <path fill="#fff" fillOpacity=".09" d="M68.5 19.5 139.5 9l-2 28L62 62l6.5-42.500Z" />
    <path fill="#2a1418" stroke="#d6a56b" strokeWidth="1.5" d="m21 47 38-5.500q5-.7 4.5 4.500l-4.8 50q-.5 5-5.5 5L8 100.500q-5 0-4-5l12-44q1-4 5-4.500Z" />
    <path fill={`url(#${id}b)`} d="m21.5 51.5 37-5.3-4.8 50L9 95.500l12.5-44Z" />
  </svg>;
}

function Card({ area, title, label, description, icon, photo, art, open, children }: {
  area: string; title: ReactNode; label: string; description: string; icon: keyof typeof icons;
  photo?: string; art?: ReactNode; open: () => void; children?: ReactNode;
}) {
  return <article className={`home-card home-card-${area} ${photo ? 'is-photo' : 'is-paper'}`}>
    <div className="home-art">{photo ? <img src={photo} alt="" className="home-photo" /> : art}</div>
    <div className="home-card-copy">
      <svg className="home-icon" viewBox="0 0 24 24" aria-hidden="true">{icons[icon]}</svg>
      <div><h2>{title}</h2><p>{description}</p></div>
    </div>
    <span className="home-arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4.5 12h15m-6-6 6 6-6 6" /></svg></span>
    <button type="button" className="home-card-hit" aria-label={`Open ${label}`} onClick={open} />
    {children}
  </article>;
}

function RemoteSwitch({ openRemote }: { openRemote: () => void }) {
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState(false);
  const refreshId = useRef(0);
  const busyRef = useRef(false);
  const details = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    try { setAddress(localStorage.getItem(remoteAddressKey) ?? ''); }
    catch { setError('Could not load the saved network address. Choose an address before starting Remote.'); }
    window.presenter.remoteCodeConfigured().then((value) => { if (active) setConfigured(value); })
      .catch((reason: unknown) => { if (active) setError(`Could not check the remote code: ${String(reason)}`); });
    const refresh = () => {
      const request = ++refreshId.current;
      window.presenter.getRemoteStatus().then((value) => {
        if (active && request === refreshId.current) setStatus(value);
      }).catch((reason: unknown) => {
        if (active && request === refreshId.current) setError(`Could not load remote status: ${String(reason)}`);
      });
    };
    const unsubscribe = window.presenter.onRemoteChanged(refresh);
    refresh();
    return () => { active = false; refreshId.current++; unsubscribe(); };
  }, []);

  function chooseAddress(value: string) {
    setAddress(value); setError(''); setNotice('');
    try { if (value) localStorage.setItem(remoteAddressKey, value); else localStorage.removeItem(remoteAddressKey); }
    catch { setError('The address was selected for this session but could not be saved.'); }
  }

  async function toggle() {
    if (busyRef.current || !status) return;
    if (!status.running && !configured) { openRemote(); return; }
    if (!status.running && (!address || !status.addresses.includes(address))) {
      setError('Choose an available network address before starting Remote.'); setOpen(true); return;
    }
    if (status.running && !window.confirm('Stopping Remote also disconnects OBS browser outputs and Projector Mirror. Continue?')) return;
    busyRef.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const next = status.running ? await window.presenter.stopRemote() : await window.presenter.startRemote(address);
      refreshId.current++; setStatus(next); setOpen(next.running);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); setOpen(true); }
    finally { busyRef.current = false; setBusy(false); }
  }

  function close() { setOpen(false); requestAnimationFrame(() => details.current?.focus({ preventScroll: true })); }

  const running = Boolean(status?.running);
  const usableAddress = Boolean(address && status?.addresses.includes(address));
  const url = status?.url;
  const failed = Boolean(error || status?.error);
  const short = busy ? (running ? 'Stopping…' : 'Starting…') : failed ? 'Check' : running ? 'On' : 'Off';
  const stateLabel = busy ? (running ? 'Stopping…' : 'Starting…') : status?.error ? 'Connection failed' : running ? 'Remote enabled' : error ? 'Action failed' : 'Remote off';
  return <div className="home-remote" onKeyDown={(event) => { if (open && event.key === 'Escape') { event.preventDefault(); close(); } }}>
    <button type="button" role="switch" aria-label="Enable Remote" aria-checked={running} className="home-switch"
      disabled={!status || configured === null || busy} onClick={() => void toggle()}><span /></button>
    <button type="button" ref={details} className={`home-remote-details${failed ? ' is-error' : ''}`} aria-expanded={open}
      aria-label={`Remote connection: ${short}`} onClick={() => setOpen(!open)}>{short}<span aria-hidden="true">▾</span></button>
    {open && <div className="home-remote-panel" role="region" aria-label="Remote connection">
      <button type="button" className="home-panel-close" aria-label="Close remote connection" onClick={close}>×</button>
      <div className={`home-remote-state${running && !status?.error ? ' is-on' : ''}${!running && failed ? ' is-error' : ''}`} role="status">
        <span aria-hidden="true" />{stateLabel}</div>
      {!running && configured && <label className="home-address">Network address
        <select value={usableAddress ? address : ''} disabled={busy || !status} onChange={(event) => chooseAddress(event.target.value)}>
          <option value="">Choose address…</option>
          {status?.addresses.map((item) => <option value={item} key={item}>{item}{item === '127.0.0.1' ? ' · this PC only' : ''}</option>)}
        </select></label>}
      {!running && configured === false && <button type="button" className="home-text-button" onClick={openRemote}>Set a remote code first →</button>}
      {!running && configured && address && status && !usableAddress && <p className="home-inline-warning">Saved address unavailable. Choose another.</p>}
      {running && url && <p className="home-remote-url">{url}</p>}
      {running && url && <div className="home-remote-tools"><button type="button" onClick={() => void navigator.clipboard.writeText(url).then(() => setNotice('Address copied.'))
        .catch(() => setError('Could not copy the address. Open Remote settings to copy it manually.'))}>Copy link</button></div>}
      {running && status?.address === '127.0.0.1' && <p className="home-inline-warning">This address works only on this PC.</p>}
      {(error || status?.error) && <p className="home-inline-warning" role="alert">{error || status?.error}</p>}
      {notice && <p className="home-inline-note" role="status">{notice}</p>}
      {running && url && status?.address !== '127.0.0.1' && <div role="group" aria-label="Remote QR code">
        <RemoteQr url={url} compact /><p>Scan, enter the code, then approve this device in User Management.</p></div>}
      {running && <p className="home-inline-note">Unencrypted HTTP · trusted staff-only network.</p>}
    </div>}
  </div>;
}

export function Home(props: {
  openBible: () => void; openSongs: () => void; openAnnouncements: () => void; openMedia: () => void; openStage: () => void;
  openRemote: () => void; openObs: () => void; openOutputs: () => void; openChat: () => void; openDevices: () => void; openSettings: () => void;
}) {
  const obs = useObsControl().state?.connection;
  return <section className="home-page" aria-labelledby="home-title"><div className="home-canvas">
    <header className="home-verse">
      <img src={vineArt} alt="" className="home-vine" />
      <p className="home-kicker">Bethel Presenter</p>
      <h1 id="home-title">Serve the <span>LORD with</span> gladness.</h1>
      <svg className="home-flourish" viewBox="0 0 184 28" aria-hidden="true"><path d="M1 25C38 4 74 14 104 18c30 4 56 0 79-16-20 21-49 26-80 22C71 20 38 11 1 25Z" /></svg>
      <p className="home-reference">Psalm 100:2</p>
    </header>
    <div className="home-row home-row-1">
    <Card area="bible" title="Bible" label="Bible" description="Read and present Scripture." icon="bible" photo={bibleArt} open={props.openBible} />
    <Card area="songs" title="Songs" label="Songs" description="Prepare lyrics and lead worship." icon="songs" photo={songsArt} open={props.openSongs} />
    </div>
    <div className="home-row home-row-2">
    <Card area="announcements" title="Bethel Announcements" label="Announcements" description="Website posts as readable slides." icon="announcements"
      art={<img src={notesArt} alt="" className="home-object home-object-notes" />} open={props.openAnnouncements} />
    <Card area="media" title="Media" label="Media" description="Images, videos and backgrounds." icon="media" photo={mediaArt} open={props.openMedia} />
    <Card area="stage" title="Stage View" label="Stage View" description="Words, timer and messages for the stage." icon="stage" photo={stageArt} open={props.openStage} />
    </div>
    <div className="home-row home-row-3">
    <Card area="remote" title="Presenter Remote" label="Presenter Remote" description="Control Presenter from a phone." icon="remote"
      art={<img src={phoneArt} alt="" className="home-object home-object-phone" />} open={props.openRemote}><RemoteSwitch openRemote={props.openRemote} /></Card>
    <Card area="obs" title="OBS Remote" label="OBS Remote" description="Control scenes and streaming in OBS." icon="obs"
      art={<img src={consoleArt} alt="" className="home-object home-object-console" />} open={props.openObs}>
      {obs && <span className={`home-obs-state${obs === 'connected' ? ' is-on' : ''}`} role="status"><span aria-hidden="true" />{connectionLabels[obs]}</span>}</Card>
    <Card area="overlays" title="Stream overlays & Mirror" label="Stream overlays and Mirror" description="Show lyrics and verses in OBS." icon="overlays"
      art={<img src={monitorArt} alt="" className="home-object home-object-monitor" />} open={props.openOutputs} />
    <div className="home-pair">
    <Card area="chat" title="Chat" label="Chat" description="Message approved team devices." icon="chat" art={<ChatArt />} open={props.openChat} />
    <Card area="users" title="User Management" label="User Management" description="Approve and remove devices." icon="users" art={<DevicesArt />} open={props.openDevices} />
    </div>
    <Card area="settings" title="Settings" label="Settings" description="Display, Bible, songs, sync and keys." icon="settings"
      art={<img src={knobArt} alt="" className="home-object home-object-knob" />} open={props.openSettings} />
    </div>
  </div></section>;
}
