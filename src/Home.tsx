import { useEffect, useRef, useState } from 'react';
import type { DisplayInfo, RemoteStatus } from '../shared/display';
import { HomeStage } from './HomeStage';
import { RemoteQr } from './RemoteQr';
import { remoteAddressKey } from './remoteAddress';
import { connectionLabels, useObsControl } from './useObsControl';
import './home.css';

function Art({ kind }: { kind: 'bible' | 'songs' | 'remote' | 'blade' }) {
  return <svg className="home-art" viewBox="0 0 180 130" fill="none" aria-hidden="true">
    {kind === 'bible' && <><path d="M89 102C71 89 51 84 23 89V24c28-5 48 0 66 13m0 65c18-13 38-18 66-13V24c-28-5-48 0-66 13m0 65V37" />
      <path d="M34 38c17-2 31 1 43 7M34 49c17-2 31 1 43 7m24-11c12-6 26-9 43-7m-43 18c12-6 26-9 43-7" /></>}
    {kind === 'songs' && <><path d="M20 92c38-10 87 11 140-3M20 80c38-10 87 11 140-3M20 68c38-10 87 11 140-3M20 56c38-10 87 11 140-3" />
      <path d="M105 29v48m0-48 24-7v47m-24-40 24-7M105 77c-12-5-23 8-11 10 5 1 11-3 11-10Zm24-8c-12-5-23 8-11 10 5 1 11-3 11-10Z" /></>}
    {kind === 'remote' && <><rect x="53" y="12" width="75" height="102" rx="12" /><rect x="62" y="25" width="57" height="70" rx="3" />
      <path d="M84 106h13M78 40l12 8-12 8V40Zm20 0 12 8-12 8V40ZM78 65l12 8-12 8V65Zm20 0 12 8-12 8V65Z" /></>}
    {kind === 'blade' && <><rect x="22" y="24" width="136" height="82" rx="8" /><path d="M22 42h136M35 33h2m8 0h2m8 0h2M38 57h35M38 69h28M38 81h32m24-23 30 15-30 15V58Z" /></>}
  </svg>;
}

function Feature({ name, description, kind, open, actionLabel, children }: {
  name: string; description: string; kind: 'bible' | 'songs' | 'remote' | 'blade';
  open?: () => void; actionLabel?: string; children?: React.ReactNode;
}) {
  return <article className={`home-card home-card-${kind}${open ? '' : ' home-card-future'}`}>
    {open && <button type="button" className="home-card-hit" aria-label={actionLabel ?? `Open ${name}`} onClick={open} />}
    <div className="home-card-copy"><span className="home-card-number">{kind === 'bible' ? '01' : kind === 'songs' ? '02' : kind === 'remote' ? '03' : '04'}</span>
      <h2>{name}</h2><p>{description}</p>{!open && <span className="home-coming">COMING SOON</span>}</div>
    <Art kind={kind} />
    {open && <span className="home-arrow" aria-hidden="true">↗</span>}
    {children}
  </article>;
}

export function Home({ openBible, openSongs, openRemote, openObs, openAnnouncements, displays, projectorDisplayId, openStage }: {
  openBible: () => void; openSongs: () => void; openRemote: () => void; openObs: () => void; openAnnouncements: () => void;
  displays: DisplayInfo[] | null; projectorDisplayId: number | null; openStage: () => void;
}) {
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showQr, setShowQr] = useState(false);
  const obs = useObsControl().state?.connection ?? 'disconnected';
  const refreshId = useRef(0);
  const busyRef = useRef(false);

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

  async function toggleRemote() {
    if (busyRef.current || !status) return;
    if (!status.running && !configured) { openRemote(); return; }
    if (!status.running && (!address || !status.addresses.includes(address))) {
      setError('Choose an available network address before starting Remote.'); return;
    }
    if (status.running && !window.confirm('Stopping Remote also disconnects OBS browser outputs and Projector Mirror. Continue?')) return;
    busyRef.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const next = status.running ? await window.presenter.stopRemote() : await window.presenter.startRemote(address);
      refreshId.current++; setStatus(next); setShowQr(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { busyRef.current = false; setBusy(false); }
  }

  const running = Boolean(status?.running);
  const usableAddress = Boolean(address && status?.addresses.includes(address));
  const url = status?.url;
  const stateLabel = busy ? (running ? 'Stopping…' : 'Starting…') : status?.error ? 'Connection failed' : running ? 'Remote enabled' : error ? 'Action failed' : 'Remote off';
  return <section className="home-page" aria-labelledby="home-title">
    <header className="home-heading"><div><p className="eyebrow">BETHEL PRESENTER · CONTROL CENTRE</p>
      <h1 id="home-title">Prepare with peace.</h1><p>Everything you need for a thoughtful presentation, in one place.</p></div>
      <span className="home-offline">DESIGNED FOR OFFLINE USE</span></header>
    <div className="home-cards">
      <Feature name="Bible" description="Read and present Scripture." kind="bible" open={openBible} actionLabel="Open Bible" />
      <Feature name="Songs" description="Prepare lyrics and lead worship." kind="songs" open={openSongs} actionLabel="Open Songs" />
      <Feature name="Remote" description="Control your presentation from a phone." kind="remote" open={openRemote} actionLabel="Open Remote settings">
        <div className="home-remote-controls">
          <div className="home-remote-row"><span>Enable Remote</span><button type="button" role="switch" aria-label="Enable Remote"
            aria-checked={running} disabled={!status || configured === null || busy} onClick={() => void toggleRemote()}
            className="home-switch"><span /></button></div>
          <div className={`home-remote-state${running && !status?.error ? ' is-on' : ''}${!running && (error || status?.error) ? ' is-error' : ''}`} role="status">
            <span aria-hidden="true" />{stateLabel}</div>
          {!running && configured && <label className="home-address">Network address
            <select value={usableAddress ? address : ''} disabled={busy || !status} onChange={(event) => chooseAddress(event.target.value)}>
              <option value="">Choose address…</option>
              {status?.addresses.map((item) => <option value={item} key={item}>{item}{item === '127.0.0.1' ? ' · this PC only' : ''}</option>)}
            </select></label>}
          {!running && configured === false && <button type="button" className="home-text-button" onClick={openRemote}>Set a remote code first →</button>}
          {!running && configured && address && !usableAddress && <p className="home-inline-warning">Saved address unavailable. Choose another.</p>}
          {running && url && <div className="home-remote-tools">
            {status.address !== '127.0.0.1' && <button type="button" onClick={() => setShowQr(!showQr)} aria-expanded={showQr}>QR code</button>}
            <button type="button" onClick={() => void navigator.clipboard.writeText(url).then(() => setNotice('Address copied.'))
              .catch(() => setError('Could not copy the address. Open Remote settings to copy it manually.'))}>Copy link</button>
          </div>}
          {running && status?.address === '127.0.0.1' && <p className="home-inline-warning">This address works only on this PC.</p>}
          {running && <p className="home-inline-note">Unencrypted HTTP · trusted staff-only network.</p>}
          {(error || status?.error) && <p className="home-inline-warning" role="alert">{error || status?.error}</p>}
          {notice && <p className="home-inline-note" role="status">{notice}</p>}
          {showQr && running && url && <div className="home-qr-panel" role="region" aria-label="Remote QR code">
            <button type="button" className="home-qr-close" aria-label="Close remote QR code" onClick={() => setShowQr(false)}>×</button>
            <RemoteQr url={url} compact /><p>Scan, enter the code, then approve this device in Remote settings.</p>
          </div>}
        </div>
      </Feature>
      <Feature name="OBS Remote" description="Switch scenes and run the broadcast." kind="blade" open={openObs} actionLabel="Open OBS Remote">
        <div className={`home-remote-state${obs === 'connected' ? ' is-on' : ''}`} role="status"><span aria-hidden="true" />{connectionLabels[obs]}</div>
        <div className="home-future-actions"><button type="button" className="home-text-button" onClick={openRemote}>Configure existing OBS outputs →</button></div>
      </Feature>
    </div>
    <HomeStage displays={displays} projectorDisplayId={projectorDisplayId} remoteUrl={running && url ? url : null} openControls={openStage} />
    <div className="home-future"><div><span className="home-future-icon" aria-hidden="true">✦</span><div><strong>Bethel Announcements</strong><p>Sync from the church website, then show them even when offline.</p></div></div><button type="button" className="button button-outline" onClick={openAnnouncements}>Open Announcements</button></div>
    <p className="home-footnote">Early testing build · Check your phone, OBS and projector before a service. Remote uses unencrypted local HTTP; use a trusted staff-only network.</p>
  </section>;
}
