import { useRef, useState } from 'react';
import { isStageNext, stageDisplay } from '../shared/stage';
import type { StageOutput } from '../shared/stage';
import type { DisplayInfo } from '../shared/display';
import { RemoteQr } from './RemoteQr';
import { saveStagePreferences, stagePreferences, useStage } from './useStage';
import './stage.css';

const choices: { output: StageOutput; name: string }[] = [
  { output: 'link', name: 'Link only' }, { output: 'second', name: 'Second screen + link' }, { output: 'third', name: 'Third screen + link' }];

export function HomeStage({ displays, projectorDisplayId, remoteUrl, openControls }: {
  displays: DisplayInfo[] | null; projectorDisplayId: number | null; remoteUrl: string | null; openControls: () => void;
}) {
  const { state, error, setError, run } = useStage();
  const [preferences, setPreferences] = useState(stagePreferences);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const enabled = Boolean(state?.enabled);
  const output = enabled && state ? state.output : preferences.output;
  const next = enabled && state ? state.next : preferences.next;
  const primaryId = displays?.find((display) => display.isPrimary)?.id ?? -1;
  const screenFor = (choice: StageOutput) => stageDisplay(displays ?? [], primaryId, choice);
  const url = remoteUrl?.replace(/\/remote$/, '/stageview') ?? null;

  async function change(task: () => Promise<unknown>) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try { await task(); } finally { busyRef.current = false; setBusy(false); }
  }
  function choose(choice: StageOutput) {
    void change(async () => {
      if (enabled && !await run(() => window.presenter.startStage({ ...preferences, next, output: choice }))) return;
      setPreferences((current) => ({ ...current, output: choice })); saveStagePreferences({ output: choice });
    });
  }
  function toggle() {
    void change(async () => {
      setShowQr(false); setCopied(false);
      await run(() => enabled ? window.presenter.stopStage() : window.presenter.startStage({ ...stagePreferences(), output, next }));
    });
  }
  function chooseNext(value: string) {
    if (!isStageNext(value)) return;
    setPreferences((current) => ({ ...current, next: value })); saveStagePreferences({ next: value });
    if (enabled) void run(() => window.presenter.setStageNext(value));
  }

  return <section className="home-stage" aria-labelledby="home-stage-title">
    <div className="home-stage-intro"><h2 id="home-stage-title">Stage view</h2>
      <p>A black screen for the platform: the Live words, what comes next, a red timer and your typed messages.</p>
      <div className="home-stage-switch"><span>Enable Stage view</span><button type="button" role="switch" aria-label="Enable Stage view" aria-checked={enabled}
        className="home-switch" disabled={!state || busy} onClick={toggle}><span /></button></div>
      {enabled && <button type="button" className="button button-outline compact" onClick={openControls}>Timer and quick type</button>}</div>
    <fieldset className="home-stage-outputs" disabled={!state || busy}><legend>Where to show it</legend>
      {choices.map((choice) => {
        const display = screenFor(choice.output);
        const projector = display !== null && display.id === projectorDisplayId;
        return <label key={choice.output}><input type="radio" name="stage-output" checked={output === choice.output}
          disabled={choice.output !== 'link' && (!display || projector)} onChange={() => choose(choice.output)} />
          <span><strong>{choice.name}</strong><small>{choice.output === 'link' ? 'Phone, tablet or TV browser on the same network'
            : !display ? 'Not connected' : projector ? `${display.label} · used by the projector` : `${display.label} · ${display.width} × ${display.height}`}</small></span></label>;
      })}</fieldset>
    <div className="home-stage-link">
      <label>Next part of a song<select value={next} onChange={(event) => chooseNext(event.target.value)}>
        <option value="stanza">Whole next stanza</option><option value="line">First line only</option></select></label>
      {enabled && (url ? <><p className="home-stage-url">{url}</p><div className="home-remote-tools">
        <button type="button" onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true)).catch(() => setError('Could not copy the link. Type it on the device instead.'))}>{copied ? 'Copied' : 'Copy stage link'}</button>
        <button type="button" aria-expanded={showQr} onClick={() => setShowQr(!showQr)}>{showQr ? 'Hide QR' : 'Show QR'}</button></div>
        {showQr && <RemoteQr url={url} compact />}
        <p className="home-stage-note">A new device asks for the remote code, then your approval in Remote settings.</p></>
        : <p className="home-stage-note">{output === 'link' ? 'Turn on Remote above. The link needs it.' : 'Turn on Remote above to use the link as well.'}</p>)}
      {state?.notice && <p className="home-inline-warning" role="status">{state.notice}</p>}
      {error && <p className="home-inline-warning" role="alert">{error}</p>}
    </div>
  </section>;
}
