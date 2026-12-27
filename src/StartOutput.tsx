import { useEffect, useRef, useState } from 'react';
import type { DisplayInfo, ProjectionState } from '../shared/display';
import './start-output.css';

export function StartOutput({ displays, selected, select, loading, error, refresh, projection, remoteRunning, onClose, onStarted }: {
  displays: DisplayInfo[] | null; selected: number | null; select: (id: number | null) => void;
  loading: boolean; error: string | null; refresh: () => Promise<void>; projection: ProjectionState | null;
  remoteRunning: boolean | null;
  onClose: () => void; onStarted: (state: ProjectionState) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [failure, setFailure] = useState('');
  const [mode, setMode] = useState<'projector' | 'remote'>('projector');
  const attaching = projection?.status !== 'stopped';
  useEffect(() => {
    const opener = document.activeElement;
    dialog.current?.showModal();
    void refresh();
    return () => {
      dialog.current?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  async function start() {
    if (busyRef.current || (mode === 'projector' && selected === null)) return;
    busyRef.current = true; setBusy(true); setFailure('');
    try {
      if (mode === 'projector') {
        if (selected === null) throw new Error('Choose a screen.');
        const current = await window.presenter.getDisplays();
        if (!current.some((display) => display.id === selected)) {
          select(null); await refresh(); throw new Error('The selected display is no longer available. Choose another screen.');
        }
        if (attaching) {
          if (!projection) throw new Error('Live output is unavailable. Try again.');
          if (projection.status === 'live' && !window.confirm('The current Live content will appear on the selected screen. Continue?')) return;
          onStarted(await window.presenter.attachProjection(selected, projection.version));
        } else onStarted(await window.presenter.startProjection(selected));
      } else {
        onStarted(await window.presenter.startProjection(null));
      }
      onClose();
    } catch (reason) { setFailure(reason instanceof Error ? reason.message : String(reason)); }
    finally { busyRef.current = false; setBusy(false); }
  }
  const screen = displays?.find((display) => display.id === selected);
  const liveDetails = projection?.song ? `${projection.song.title}: ${projection.song.slides[projection.song.index]?.text ?? ''}`
    : projection?.bible ? `${projection.bible.reference}: ${projection.bible.text}`
    : projection?.media ? `Media: ${projection.media.name}` : projection?.text ?? '';
  return <dialog ref={dialog} className="start-output-dialog" aria-labelledby="start-output-title"
    onCancel={(event) => { event.preventDefault(); if (!busyRef.current) onClose(); }}>
    <div className="start-output-heading"><div><p className="eyebrow">PRESENTATION OUTPUT</p><h2 id="start-output-title">{attaching ? 'Add projector' : 'Start output'}</h2></div>
      <button className="icon-button" aria-label="Close start output" disabled={busy} onClick={onClose}>×</button></div>
    {!attaching && <fieldset className="start-output-displays"><legend>Output mode</legend>
      <label><input type="radio" name="output-mode" checked={mode === 'projector'} onChange={() => setMode('projector')} />
        <span><strong>Projector + OBS &amp; Remote</strong><small>Show Live on a selected screen and make it available to OBS and Remote.</small></span></label>
      <label><input type="radio" name="output-mode" checked={mode === 'remote'} onChange={() => setMode('remote')} />
        <span><strong>OBS &amp; Remote only</strong><small>No projector window is shown. Projector Mirror is unavailable.</small></span></label>
    </fieldset>}
    <p className="muted">OBS and phone access also require the Remote service to be enabled. Sending Live does not confirm that OBS is broadcasting.</p>
    {!remoteRunning && <p className="warning">{remoteRunning === null ? 'Remote service status is unavailable.' : 'Remote service is off. Enable it before connecting OBS or a phone.'}</p>}
    {(failure || ((mode === 'projector' || attaching) && error)) && <p className="error" role="alert">{failure || error}</p>}
    {(mode === 'projector' || attaching) && <>
    <div className="start-output-heading"><strong>Connected screens</strong>
      <button className="button button-outline compact" disabled={loading || busy} onClick={() => void refresh()}>Refresh</button></div>
    {loading && <p role="status">Checking screens...</p>}
    {!loading && displays?.length === 0 && <p className="warning">No screens detected. Connect a display and refresh.</p>}
    <fieldset className="start-output-displays" disabled={busy || loading}><legend className="screen-reader-only">Output screen</legend>
      {displays?.map((display) => <label key={display.id}><input type="radio" name="start-output-screen"
        checked={selected === display.id} onChange={() => select(display.id)} />
        <span><strong>{display.label}</strong><small>{display.width} × {display.height}{display.isPrimary ? ' · Primary screen' : ' · External screen'}</small></span></label>)}
    </fieldset>
    {screen?.isPrimary && <p className="warning">This is the primary screen. Output may cover your controls. Escape in the output window closes it.</p>}
    </>}
    <div className="start-output-info"><strong>When output starts</strong>
      {attaching ? <>
        <p>{projection?.status === 'live' ? 'The current Live content will appear on the selected screen after confirmation.' : 'The selected screen will open blank.'}</p>
        {projection?.status === 'live' && <p><strong>Current Live:</strong> {liveDetails.slice(0, 180)}{liveDetails.length > 180 ? '…' : ''}</p>}
        {projection?.media?.type === 'video' && <p>A video will restart on the projector.</p>}
      </> : <>
        <p>{projection?.pending ? 'The last Live content may return after an explicit Stop. If stopped while Blank, output starts blank.' : 'Output starts blank unless restoring the last Live content.'}</p>
        <p>Selections made while stopped do not replace the last Live content. Screen-free media audio is muted.</p></>}</div>
    <div className="start-output-actions"><button className="button button-outline" disabled={busy} onClick={onClose}>Cancel</button>
      <button className="button button-primary" disabled={busy || ((mode === 'projector' || attaching) && (loading || selected === null || !screen || Boolean(error)))}
        onClick={() => void start()}>{busy ? 'Starting...' : attaching ? 'Add projector' : 'Start output'}</button></div>
  </dialog>;
}
