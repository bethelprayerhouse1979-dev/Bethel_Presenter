import { useEffect, useRef, useState } from 'react';
import { isStageMinutes, isStageNext, isTimerMode, stageMessageLimit, stageMinutesLimit, stageTimerText } from '../shared/stage';
import type { StageTimer, StageTimerMode } from '../shared/stage';
import { saveStagePreferences, useStage } from './useStage';
import './stage.css';

function TimerText({ timer }: { timer: StageTimer }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    if (timer.startedAt === null) return;
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [timer]);
  const text = stageTimerText(timer, now);
  return <p className={`stage-time${text.startsWith('-') ? ' is-over' : ''}`} role="timer" aria-label="Stage timer">{text}</p>;
}

export function StagePanel({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const { state, error, run } = useStage();
  const [draft, setDraft] = useState('');
  const [minutes, setMinutes] = useState('');
  const handle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const enabled = Boolean(state?.enabled);
  const seconds = state?.timer.seconds;
  useEffect(() => { if (!enabled) { setDraft(''); setOpen(false); } }, [enabled]);
  // After the controls reload, the message still on stage must stay editable and clearable here.
  const loaded = state !== null;
  useEffect(() => { if (state) setDraft(state.message); }, [loaded]);
  useEffect(() => { if (seconds) setMinutes(String(seconds / 60)); }, [seconds]);
  useEffect(() => { if (open && enabled) input.current?.focus({ preventScroll: true }); }, [open, enabled]);
  if (!state || !enabled) return null;

  const { timer } = state;
  const running = timer.startedAt !== null;
  const showing = Boolean(state.message.trim());
  function close() { setOpen(false); requestAnimationFrame(() => handle.current?.focus({ preventScroll: true })); }
  function type(text: string) { setDraft(text); void run(() => window.presenter.setStageMessage(text)); }
  function setTimer(mode: StageTimerMode, value: string) {
    setMinutes(value);
    const next = Number(value);
    if (!isStageMinutes(next)) return;
    saveStagePreferences({ mode, minutes: next });
    void run(() => window.presenter.changeStageTimer({ action: 'set', mode, minutes: next }));
  }

  return <>
    {!open && <button type="button" ref={handle} className={`chat-handle stage-handle${showing ? ' has-unread' : ''}`} onClick={() => setOpen(true)}
      aria-label={`Stage view controls${showing ? ', message showing' : ''}`}><span aria-hidden="true">STAGE</span></button>}
    {open && <section className="stage-panel" aria-labelledby="stage-panel-title" onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); close(); } }}>
      <div className="panel-header"><h2 id="stage-panel-title">Stage view</h2><button type="button" className="icon-button" aria-label="Close Stage view controls" onClick={close}>×</button></div>
      <label className="stage-type">Quick type<input ref={input} value={draft} maxLength={stageMessageLimit} autoComplete="off" placeholder="Shows on stage as you type"
        onChange={(event) => type(event.target.value)} /></label>
      <div className="stage-row"><span className="muted" role="status">{showing ? 'Showing on stage' : 'Nothing typed'}</span>
        <button type="button" className="button button-outline compact" aria-disabled={!draft} onClick={() => { if (draft) type(''); input.current?.focus(); }}>Clear message</button></div>
      <div className="stage-row stage-timer-row"><TimerText timer={timer} />
        <button type="button" className="button button-primary compact" onClick={() => void run(() => window.presenter.changeStageTimer({ action: running ? 'pause' : 'start' }))}>{running ? 'Pause' : 'Start'}</button>
        <button type="button" className="button button-outline compact" onClick={() => void run(() => window.presenter.changeStageTimer({ action: 'reset' }))}>Reset</button></div>
      <div className="stage-row"><label>Count<select value={timer.mode} disabled={running} onChange={(event) => { if (isTimerMode(event.target.value)) setTimer(event.target.value, String(timer.seconds / 60)); }}>
        <option value="down">Down</option><option value="up">Up</option></select></label>
        {timer.mode === 'down' && <label>Minutes<input type="number" min={1} max={stageMinutesLimit} step={1} value={minutes} disabled={running}
          onChange={(event) => setTimer(timer.mode, event.target.value)} onBlur={() => setMinutes(String(timer.seconds / 60))} /></label>}
        <label>Next<select value={state.next} onChange={(event) => { const next = event.target.value; if (isStageNext(next)) { saveStagePreferences({ next }); void run(() => window.presenter.setStageNext(next)); } }}>
          <option value="stanza">Stanza</option><option value="line">First line</option></select></label></div>
      {state.notice && <p className="warning">{state.notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>}
  </>;
}
