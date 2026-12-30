import { useEffect, useRef, useState } from 'react';
import type { SongHistoryItem, SongLibrary, SongStage } from '../shared/songs';

export function SongMaintenance({ onClose, onLibrary }: { onClose: () => void; onLibrary: (library: SongLibrary) => void }) {
  const [stage, setStage] = useState<SongStage | null>(null);
  const [backups, setBackups] = useState<SongHistoryItem[]>([]);
  const [reset, setReset] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshHistory() {
    setBackups(await window.presenter.listSongBackups());
  }

  useEffect(() => {
    let active = true;
    window.presenter.listSongBackups().then((items) => { if (active) setBackups(items); })
      .catch((failure: unknown) => { if (active) setError(`Could not load backup history: ${failure instanceof Error ? failure.message : String(failure)}`); });
    return () => { active = false; };
  }, []);

  async function run(action: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setError(null); setMessage(null);
    try { await action(); }
    catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      try { onLibrary(await window.presenter.getSongs()); }
      catch (reloadFailure) { setError(`Operation failed and library reload failed: ${String(reloadFailure)}. Original error: ${String(failure)}`); }
    } finally { busyRef.current = false; setBusy(false); }
  }

  return <div className="song-modal-backdrop"><section className="song-modal song-maintenance" role="dialog" aria-modal="true" aria-labelledby="song-maintenance-title">
    <div className="panel-header"><div><p className="eyebrow">LOCAL SONG LIBRARY</p><h2 id="song-maintenance-title">Import &amp; backup</h2></div>
      <button className="button button-outline compact" onClick={onClose} disabled={busy}>Close</button></div>
    <p className="muted">Website snapshots and Presenter backups are different files. Neither contains a branch credential.</p>
    {error && <p className="error" role="alert">{error}</p>}{message && <p className="notice" role="status">{message}</p>}
    <div className="song-maintenance-section"><h3>Website song snapshot</h3>
      <p className="muted">This Presenter accepts version 1 and version 2 website song snapshots. Unsupported formats are rejected without changing songs.</p>
      <p className="muted">Merge adds and updates by website identity; absent songs and local-only songs remain. Conflicts retain local edits.</p>
      <div className="song-actions"><button className="button button-primary compact" disabled={busy} onClick={() => void run(async () => {
        setStage(null); setStage(await window.presenter.stageWebsiteSongSync());
      })}>Download and review website songs</button>
        <button className="button button-outline compact" disabled={busy} onClick={() => void run(async () => setStage(await window.presenter.stageSongs('merge')))}>Choose file to merge</button>
        <button className="button button-outline compact" disabled={busy} onClick={() => void run(async () => setStage(await window.presenter.stageSongs('replace')))}>Replace entire library from file</button></div>
      <p className="muted">Replace clears local songs, edits, hidden state and the song schedule. A pre-operation backup is made first. An empty snapshot cannot be used to replace.</p>
    </div>
    <div className="song-maintenance-section"><h3>Presenter song backup</h3>
      <p className="muted">Includes website bases, local songs and edits, review notes and flags, hidden songs, and the song schedule. Bible and media are not included.</p>
      <div className="song-actions"><button className="button button-outline compact" disabled={busy} onClick={() => void run(async () => {
        const result = await window.presenter.exportSongBackup(); if (result) { setMessage(result); await refreshHistory(); }
      })}>Export backup</button>
        <button className="button button-outline compact" disabled={busy} onClick={() => void run(async () => setStage(await window.presenter.stageSongs('restore')))}>Choose backup to restore</button></div>
      <h4>App-managed backup history</h4>
      {backups.length ? backups.map((item) => <div className="song-history-row" key={item.id}>
        <span>{item.date} · {item.count} songs</span><button className="button button-outline compact" disabled={busy} onClick={() => void run(async () => setStage(await window.presenter.stageSongBackup(item.id)))}>Review restore</button>
      </div>) : <p className="muted">No app-managed backups yet.</p>}
      <p className="muted">The latest successful app-managed copy and two previous copies are retained for imports and backups. Manually exported files are not pruned.</p>
    </div>
    {stage && <div className="song-maintenance-section song-stage" role="region" aria-label="Staged operation">
      <h3>Review {stage.intent === 'merge' ? 'merge' : stage.intent === 'replace' ? 'replacement' : 'restore'}</h3>
      <p><strong>{stage.source}</strong> · {stage.date} · {stage.count} songs</p><p>{stage.summary}</p>
      <p className="muted">{stage.intent === 'merge' ? 'Absent songs are not removed.' : 'The existing song library and schedule will be replaced after a recoverable backup is made.'} Live output remains unchanged.</p>
      <div className="song-actions"><button className="button button-outline compact" onClick={() => setStage(null)} disabled={busy}>Cancel</button>
        <button className="button button-primary compact" disabled={busy} onClick={() => {
          if (stage.intent !== 'merge' && !window.confirm(`Confirm ${stage.intent} of the entire Presenter song library?`)) return;
          void run(async () => {
            const result = await window.presenter.applyStagedSongs(stage.token);
            onLibrary(result.library); setStage(null); setMessage(result.message); await refreshHistory();
          });
        }}>Confirm {stage.intent}</button></div>
    </div>}
    <div className="song-maintenance-section song-danger"><h3>Hard reset songs</h3>
      <p className="muted">Clears all local and downloaded songs, local review data and the song schedule on this computer only. A backup is made first. Live and the website are unchanged.</p>
      <label className="song-label">Type RESET to confirm<input value={reset} onChange={(event) => setReset(event.target.value)} /></label>
      <button className="button button-outline compact" disabled={busy || reset !== 'RESET'} onClick={() => {
        if (!window.confirm('Reset the entire local song library and song schedule?')) return;
        void run(async () => { const result = await window.presenter.resetSongs(reset); onLibrary(result.library); setReset(''); setStage(null); setMessage(result.message); await refreshHistory(); });
      }}>Reset local song library</button>
    </div>
    <div className="song-maintenance-section"><h3>Website sync</h3>
      <p className="muted">Configure the website address and branch credential in Settings &gt; Sync. Downloading stages a review; it does not change songs until you confirm the merge.</p>
      <p className="muted">The shared library includes unpublished songs. Missing songs and local edits are preserved; Owner-private notes are excluded. After a website restore, the Owner coordinates review with Presenter operators.</p>
    </div>
  </section></div>;
}
