import { useEffect, useRef, useState } from 'react';
import { ObsScenes } from './ObsScenes';
import { useObsControl } from './useObsControl';
import './obs-control.css';

export function ObsQuick() {
  const { state, error, busy, act } = useObsControl();
  const [open, setOpen] = useState(false);
  const handle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ id: number; x: number } | null>(null);
  const dragged = useRef(false);
  const shown = state?.connection === 'connected' || state?.connection === 'reconnecting';

  useEffect(() => { if (open) { dragged.current = false; panel.current?.focus({ preventScroll: true }); } }, [open]);
  useEffect(() => { if (!shown) setOpen(false); }, [shown]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('.drawer, .song-modal-backdrop, dialog[open]')) return;
      event.preventDefault();
      close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!state || !shown) return null;

  function close() { setOpen(false); requestAnimationFrame(() => handle.current?.focus({ preventScroll: true })); }
  return <>
    {!open && <button type="button" ref={handle} className={`obs-handle${state.connection === 'connected' ? '' : ' is-waiting'}`}
      aria-label={`OBS quick control. ${state.connection === 'connected' ? `Live scene: ${state.programScene ?? 'none'}` : 'Reconnecting'}`} aria-expanded={false}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        dragged.current = false;
        drag.current = { id: event.pointerId, x: event.clientX };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (drag.current?.id !== event.pointerId || drag.current.x - event.clientX < 16) return;
        drag.current = null; dragged.current = true; setOpen(true);
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onClick={() => { if (!dragged.current) setOpen(true); dragged.current = false; }}>
      <span aria-hidden="true">OBS</span></button>}
    {open && <section ref={panel} tabIndex={-1} className="obs-quick" aria-labelledby="obs-quick-title">
      <div className="panel-header"><h2 id="obs-quick-title">OBS scenes</h2>
        <button type="button" className="icon-button" aria-label="Close OBS quick control" onClick={close}>×</button></div>
      {state.connection === 'connected' ? <ObsScenes state={state} busy={busy} act={act} />
        : <p className="warning" role="status">OBS connection lost. Reconnecting… Check OBS directly until it returns.</p>}
      {(error || state.error) && <p className="error" role="alert">{error || state.error}</p>}
    </section>}
  </>;
}
