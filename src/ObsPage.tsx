import { useEffect, useRef, useState } from 'react';
import { silentDb } from '../shared/obsControl';
import type { ObsAction, ObsAudioInput, ObsControlState, ObsFound, ObsHealth, ObsOutputPhase } from '../shared/obsControl';
import { ObsScenes } from './ObsScenes';
import { connectionLabels, obsMessage, useObsControl } from './useObsControl';
import './obs-control.css';

const phases: Record<ObsOutputPhase, string> = { stopped: 'Off', starting: 'Starting…', active: 'On', reconnecting: 'Reconnecting…', paused: 'Paused', stopping: 'Stopping…' };
const faderMinimum = -60;

export function Connection({ state, run, busy }: { state: ObsControlState; run: (task: () => Promise<unknown>) => Promise<boolean>; busy: boolean }) {
  const [host, setHost] = useState(state.host);
  const [port, setPort] = useState(String(state.port));
  const [password, setPassword] = useState('');
  const [savePassword, setSavePassword] = useState(true);
  const [autoConnect, setAutoConnect] = useState(state.autoConnect);
  const [found, setFound] = useState<ObsFound[] | null>(null);
  const [discoveryNotice, setDiscoveryNotice] = useState('');
  const [task, setTask] = useState<'find' | 'connect' | null>(null);
  const waiting = state.connection === 'connecting' || state.connection === 'reconnecting';
  const savedHere = state.passwordSaved && host.trim() === state.host && Number(port) === state.port;

  async function find() {
    setTask('find'); setFound(null); setDiscoveryNotice('');
    await run(async () => {
      const { found: items, localNotice } = await window.presenter.findObs(Number(port));
      setFound(items);
      setDiscoveryNotice(localNotice);
      if (items.length === 1) { setHost(items[0].host); setPort(String(items[0].port)); }
    });
    setTask(null);
  }
  async function connect(event: React.FormEvent) {
    event.preventDefault();
    setTask('connect');
    if (await run(() => window.presenter.connectObs({ host: host.trim(), port: Number(port), password: password || null, savePassword, autoConnect }))) setPassword('');
    setTask(null);
  }
  return <form className="panel obs-connect" onSubmit={(event) => void connect(event)}>
    <h2>Connect to OBS Studio</h2>
    <ol className="muted"><li>Open OBS Studio 28 or later.</li><li>Choose <strong>Tools &gt; WebSocket Server Settings</strong> and turn on <strong>Enable WebSocket server</strong>.</li>
      <li>Choose <strong>Show Connect Info</strong> to see its password.</li></ol>
    <div className="obs-find"><button type="button" className="button button-outline" disabled={busy || waiting} onClick={() => void find()}>{task === 'find' ? 'Looking for OBS…' : 'Find OBS'}</button>
      <span className="muted">Checks the local OBS configured port, plus the entered port on this computer and local network.</span></div>
    {discoveryNotice && <p className="muted" role="status">{discoveryNotice}</p>}
    {found && <div role="status">{found.length === 0 ? <p className="warning">OBS was not found. Check that its WebSocket server is on, or enter the address yourself.</p>
      : <ul className="obs-found">{found.map((item) => <li key={`${item.host}:${item.port}`}><button type="button" className="button button-outline"
        aria-pressed={host === item.host && Number(port) === item.port} onClick={() => { setHost(item.host); setPort(String(item.port)); }}>
        {item.host === '127.0.0.1' ? 'This computer' : item.host}:{item.port} · OBS {item.obsVersion ?? 'version unknown'}{item.needsPassword ? ' · needs password' : ''}</button></li>)}</ul>}</div>}
    <div className="obs-fields">
      <label>Address<input value={host} onChange={(event) => setHost(event.target.value)} spellCheck={false} required /></label>
      <label>Port<input value={port} onChange={(event) => setPort(event.target.value)} inputMode="numeric" required /></label>
      <label>WebSocket password<input type="password" autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)}
        placeholder={savedHere ? 'Saved. Leave empty to use it' : 'Leave empty if OBS has none'} /></label>
    </div>
    <label className="confirmation"><input type="checkbox" checked={savePassword} onChange={(event) => setSavePassword(event.target.checked)} /><span>Remember the password, protected by this Windows account</span></label>
    <label className="confirmation"><input type="checkbox" checked={autoConnect} onChange={(event) => setAutoConnect(event.target.checked)} /><span>Connect when Presenter starts</span></label>
    <div className="actions"><button type="submit" className="button button-primary" disabled={busy || waiting}>{task === 'connect' ? 'Connecting…' : 'Connect'}</button>
      {waiting && <button type="button" className="button button-outline" onClick={() => void window.presenter.disconnectObs()}>Stop trying</button>}
      <button type="button" className="button button-outline" disabled={busy} onClick={() => {
        if (window.confirm('Forget the saved OBS address and password?')) void run(async () => {
          const next = await window.presenter.forgetObs();
          setHost(next.host); setPort(String(next.port)); setAutoConnect(false); setPassword('');
        });
      }}>Forget saved connection</button></div>
    <p className="muted">The password is never sent as plain text, but the connection is not encrypted. Use a trusted staff-only network.</p>
  </form>;
}

function Pictures({ studioMode }: { studioMode: boolean }) {
  const [pictures, setPictures] = useState<{ program: string | null; preview: string | null }>({ program: null, preview: null });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const refreshNow = useRef<() => void>(() => {});
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    let inFlight = false;
    const refresh = async (manual: boolean) => {
      if (inFlight) return;
      window.clearTimeout(timer);
      inFlight = true;
      if (active) setLoading(true);
      try {
        if (manual || !document.hidden) {
          const next = await window.presenter.getObsPictures();
          if (active) { setPictures(next); setError(''); }
        }
      } catch (reason) { if (active) { setPictures({ program: null, preview: null }); setError(obsMessage(reason)); } }
      finally {
        inFlight = false;
        if (active) { setLoading(false); timer = window.setTimeout(() => void refresh(false), 1000); }
      }
    };
    refreshNow.current = () => void refresh(true);
    void refresh(false);
    return () => { active = false; window.clearTimeout(timer); refreshNow.current = () => {}; };
  }, []);
  return <div className={`obs-pictures${studioMode ? ' is-studio' : ''}`}>
    {studioMode && <figure className="is-preview"><figcaption>PREVIEW</figcaption>{pictures.preview ? <img src={pictures.preview} alt="OBS Preview scene" /> : <div>No picture</div>}</figure>}
    <figure className="is-live"><figcaption>LIVE SCENE</figcaption>{pictures.program ? <img src={pictures.program} alt="OBS live scene" /> : <div>No picture</div>}</figure>
    <p className="muted obs-hint">{error ? `Picture unavailable. ${error}` : 'Updates about once a second, without sound or transitions.'}</p>
    <button type="button" className="button button-outline compact obs-refresh" disabled={loading} onClick={() => refreshNow.current()}>
      {loading ? 'Refreshing…' : 'Refresh picture'}</button>
  </div>;
}

function Fader({ input, onError }: { input: ObsAudioInput; onError: (message: string) => void }) {
  const [dragging, setDragging] = useState<number | null>(null);
  const next = useRef<number | null>(null);
  const sending = useRef(false);
  const settle = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(settle.current), []);
  const maximum = Math.max(0, Math.ceil(input.volumeDb));
  const value = dragging ?? Math.max(faderMinimum, Math.min(maximum, input.volumeDb));
  const shown = dragging ?? input.volumeDb;
  async function send(db: number) {
    next.current = db;
    if (sending.current) return;
    sending.current = true;
    window.clearTimeout(settle.current);
    try {
      while (next.current !== null) {
        const wanted: number = next.current;
        next.current = null;
        await window.presenter.obsAction({ kind: 'volume', input: input.name, db: wanted <= faderMinimum ? silentDb : wanted });
      }
      // OBS reports the new level a moment later; until then the old one would pull the fader back.
      settle.current = window.setTimeout(() => setDragging(null), 300);
    } catch (reason) { next.current = null; setDragging(null); onError(obsMessage(reason)); }
    finally { sending.current = false; }
  }
  return <div className="obs-fader">
    <span className="obs-fader-name">{input.name}</span>
    <input type="range" min={faderMinimum} max={maximum} step={1} value={value} aria-label={`${input.name} volume`}
      aria-valuetext={shown <= faderMinimum ? 'Silent' : `${shown.toFixed(0)} decibels`}
      onChange={(event) => { const db = Number(event.target.value); setDragging(db); void send(db); }} />
    <output>{shown <= faderMinimum ? '−∞' : shown.toFixed(0)} dB</output>
    <button type="button" className={`button button-outline compact${input.muted ? ' is-muted' : ''}`} aria-pressed={input.muted} aria-label={`Mute ${input.name}`}
      onClick={() => void window.presenter.obsAction({ kind: 'mute', input: input.name, muted: !input.muted }).catch((reason: unknown) => onError(obsMessage(reason)))}>
      {input.muted ? 'Muted' : 'Mute'}</button>
  </div>;
}

function Output({ title, phase, detail, busy, start, stop, confirmStart, confirmStop, act, children }: {
  title: string; phase: ObsOutputPhase; detail?: string | null; busy: boolean; start: ObsAction; stop: ObsAction;
  confirmStart?: string; confirmStop: string; act: (action: ObsAction) => Promise<boolean>; children?: React.ReactNode;
}) {
  const off = phase === 'stopped';
  return <div className={`obs-output${off ? '' : ' is-on'}`}><div><strong>{title}</strong><span role="status">{phases[phase]}{detail ? ` · ${detail}` : ''}</span></div>
    <div>{children}<button type="button" className={`button compact ${off ? 'button-outline' : 'button-primary'}`} aria-label={`${off ? 'Start' : 'Stop'} ${title.toLowerCase()}`}
      disabled={busy || phase === 'stopping'} onClick={() => {
        const question = off ? confirmStart : confirmStop;
        if (!question || window.confirm(question)) void act(off ? start : stop);
      }}>{off ? 'Start' : 'Stop'}</button></div></div>;
}

function Controls({ state, busy, act, setError }: {
  state: ObsControlState; busy: boolean; act: (action: ObsAction) => Promise<boolean>; setError: (message: string) => void;
}) {
  const [health, setHealth] = useState<ObsHealth | null>(null);
  const [duration, setDuration] = useState('');
  useEffect(() => { setDuration(state.transitionDuration === null ? '' : String(state.transitionDuration)); }, [state.transitionDuration, state.transition]);
  useEffect(() => {
    let active = true;
    const refresh = () => { window.presenter.getObsHealth().then((next) => { if (active) setHealth(next); }).catch(() => { if (active) setHealth(null); }); };
    refresh();
    const timer = window.setInterval(refresh, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  function saveDuration() {
    if (state.transitionDuration === null || Number(duration) === state.transitionDuration) return;
    const milliseconds = Number(duration);
    if (!Number.isSafeInteger(milliseconds) || milliseconds < 50 || milliseconds > 20_000) {
      setError('Enter a transition time from 50 to 20000 milliseconds.'); setDuration(String(state.transitionDuration)); return;
    }
    void act({ kind: 'transition-duration', milliseconds });
  }
  return <div className="obs-grid">
    <section className="panel" aria-label="OBS picture"><Pictures studioMode={state.studioMode} /></section>
    <section className="panel" aria-labelledby="obs-scenes-title"><h2 id="obs-scenes-title">Scenes</h2><ObsScenes state={state} busy={busy} act={act} /></section>
    <section className="panel" aria-labelledby="obs-outputs-title"><h2 id="obs-outputs-title">Broadcast</h2>
      <Output title="Stream" phase={state.stream} detail={health?.streamTimecode?.split('.')[0]} busy={busy} act={act} start={{ kind: 'stream', active: true }} stop={{ kind: 'stream', active: false }}
        confirmStart="Start streaming now? Viewers will see the live scene." confirmStop="Stop the stream? Viewers will lose the broadcast." />
      <Output title="Recording" phase={state.record} detail={health?.recordTimecode?.split('.')[0]} busy={busy} act={act} start={{ kind: 'record', active: true }} stop={{ kind: 'record', active: false }}
        confirmStop="Stop the recording?">{(state.record === 'active' || state.record === 'paused') && <button type="button" className="button button-outline compact" disabled={busy}
          onClick={() => void act({ kind: 'record-pause', paused: state.record === 'active' })}>{state.record === 'active' ? 'Pause' : 'Resume'}</button>}</Output>
      {state.virtualCamera && <Output title="Virtual camera" phase={state.virtualCamera} busy={busy} act={act} start={{ kind: 'virtual-camera', active: true }} stop={{ kind: 'virtual-camera', active: false }}
        confirmStop="Stop the virtual camera? Video calls using it will lose the picture." />}
      <dl className="obs-health"><div><dt>Frame rate</dt><dd>{health?.fps?.toFixed(0) ?? '–'} fps</dd></div><div><dt>OBS CPU</dt><dd>{health?.cpu?.toFixed(0) ?? '–'}%</dd></div>
        <div><dt>Dropped</dt><dd>{health?.streamDroppedPercent?.toFixed(1) ?? '–'}%</dd></div><div><dt>Disk free</dt><dd>{typeof health?.diskFreeMb === 'number' ? (health.diskFreeMb / 1024).toFixed(0) : '–'} GB</dd></div></dl>
      <div className="obs-fields"><label>Transition<select value={state.transition ?? ''} disabled={busy} onChange={(event) => void act({ kind: 'select-transition', name: event.target.value })}>
        {state.transition === null && <option value="">None</option>}{state.transitions.map((name) => <option key={name}>{name}</option>)}</select></label>
        {state.transitionDuration !== null && <label>Time (ms)<input value={duration} inputMode="numeric" disabled={busy} onChange={(event) => setDuration(event.target.value)}
          onBlur={saveDuration} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></label>}</div></section>
    <section className="panel" aria-labelledby="obs-audio-title"><h2 id="obs-audio-title">Audio</h2>
      <p className="muted obs-hint">Audio changes can affect the broadcast immediately, including in Studio Mode.</p>
      {state.audio.length ? state.audio.map((input) => <Fader key={input.name} input={input} onError={setError} />) : <p className="muted">OBS has no audio sources.</p>}</section>
    <section className="panel" aria-labelledby="obs-items-title"><h2 id="obs-items-title">Sources</h2>
      <p className="muted obs-hint">{state.itemsScene ? <>In {state.studioMode ? 'Preview' : 'the live scene'}: <strong>{state.itemsScene}</strong></> : 'No scene is selected.'}</p>
      <p className="muted obs-hint">Source visibility changes may affect the live scene when scenes or sources are shared.</p>
      {state.items.map((item) => <label className="obs-toggle" key={item.id}><input type="checkbox" role="switch" checked={item.enabled} disabled={busy || !state.itemsScene}
        onChange={(event) => { if (state.itemsScene) void act({ kind: 'scene-item', scene: state.itemsScene, id: item.id, enabled: event.target.checked }); }} /><span>{item.name}</span></label>)}
      {state.itemsScene && !state.items.length && <p className="muted">This scene has no sources.</p>}</section>
  </div>;
}

export function ObsPage({ openOutputs }: { openOutputs: () => void }) {
  const { state, error, setError, busy, run, act } = useObsControl();
  const connected = state?.connection === 'connected';
  return <section className="obs-page" aria-labelledby="obs-page-title">
    <header className="obs-heading"><div><p className="eyebrow">OBS STUDIO</p><h1 id="obs-page-title">OBS Remote</h1></div>
      <div className="obs-connection"><span className={`obs-status is-${state?.connection ?? 'disconnected'}`} role="status">{state ? connectionLabels[state.connection] : 'Loading…'}
        {connected && ` · ${state.host === '127.0.0.1' ? 'this computer' : state.host} · OBS ${state.obsVersion ?? ''}`}</span>
        {connected && <button type="button" className="button button-outline compact" disabled={busy} onClick={() => void run(() => window.presenter.disconnectObs())}>Disconnect</button>}
        <button type="button" className="button button-outline compact" onClick={openOutputs}>Lower-third outputs</button></div></header>
    {(error || state?.error) && <p className="error" role="alert">{error || state?.error}</p>}
    {state?.notice && <p className="warning" role="status">{state.notice}</p>}
    {state && (connected ? <Controls state={state} busy={busy} act={act} setError={setError} /> : <Connection state={state} run={run} busy={busy} />)}
  </section>;
}
