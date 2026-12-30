import { useEffect, useState } from 'react';
import type { ObsPreviewRestartResult } from '../shared/obsControl';
import { ObsScenes } from './ObsScenes';
import { useObsControl } from './useObsControl';
import { useEdgeTab } from './useEdgeTab';
import './obs-control.css';

export function ObsQuick({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  const { state, error, busy, run, act } = useObsControl();
  const [open, setOpen] = useState(false);
  const [restartResult, setRestartResult] = useState<ObsPreviewRestartResult | null>(null);
  const tab = useEdgeTab('bethel-presenter-obs-quick-position', { edge: 'right', fraction: 0.5 }, 'OBS');
  const { handle, panel } = tab;
  const shown = state?.connection === 'connected' || state?.connection === 'reconnecting';

  useEffect(() => { onOpenChange?.(open && Boolean(shown)); return () => onOpenChange?.(false); }, [open, shown, onOpenChange]);
  useEffect(() => { panel?.focus({ preventScroll: true }); }, [panel]);
  useEffect(() => { if (!shown) setOpen(false); }, [shown]);
  useEffect(() => { setRestartResult(null); }, [state?.previewScene, state?.studioMode, state?.connection]);
  useEffect(() => {
    if (!open) return;
    const onOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel?.contains(event.target) && !handle.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onOutside);
    return () => document.removeEventListener('pointerdown', onOutside);
  }, [open, panel]);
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

  function close() { setOpen(false); tab.focusHandle(); }
  if (!state || !shown) return null;

  return <>
    {!open && <button type="button" {...tab.handleProps(() => setOpen(true))} className={`obs-handle ${tab.className}${state.connection === 'connected' ? '' : ' is-waiting'}`}
      aria-label={`OBS quick control. ${state.connection === 'connected' ? `Live scene: ${state.programScene ?? 'none'}` : 'Reconnecting'}`}
      aria-expanded={false}>
      <span aria-hidden="true">OBS</span></button>}
    {open && <section ref={tab.setPanel} tabIndex={-1} className="obs-quick" aria-labelledby="obs-quick-title"
      style={tab.panelStyle(330)}>
      <div className="panel-header"><h2 id="obs-quick-title">OBS scenes</h2>
        <button type="button" className="icon-button" aria-label="Close OBS quick control" onClick={close}>×</button></div>
      {state.connection === 'connected' ? <ObsScenes state={state} busy={busy} act={act}>
        <div className="obs-preview-restart">
          <div className="obs-preview-restart-title"><span className="obs-preview-restart-icon" aria-hidden="true">↻</span>Prepare Preview</div>
          <p>Restart visible video and browser sources. Known shared Live sources are skipped; indirect sharing can still affect Live.</p>
          <button type="button" className="button button-outline compact" disabled={busy || !state.previewScene}
            onClick={() => {
              const scene = state.previewScene;
              if (!scene) return;
              setRestartResult(null);
              void run(async () => { setRestartResult(await window.presenter.restartObsPreview(scene)); });
            }}>{busy ? 'Working…' : 'Restart Preview sources'}</button>
          {restartResult && <div className="obs-preview-restart-result" role="status">
            <strong>Preview: {restartResult.scene}</strong>
            <p>{restartResult.restarted.length ? `Restarted: ${restartResult.restarted.join(', ')}.` : 'No sources were restarted.'}</p>
            {restartResult.skippedShared.length > 0 && <p>Skipped because also in Live: {restartResult.skippedShared.join(', ')}.</p>}
            {restartResult.unsupported.length > 0 && <p>Not restartable: {restartResult.unsupported.join(', ')}.</p>}
            {restartResult.failed.map((item) => <p key={item.name}>Restart not confirmed for {item.name}: {item.reason}</p>)}
            {restartResult.stopped && <p>Stopped: {restartResult.stopped}</p>}
          </div>}
        </div>
      </ObsScenes>
        : <p className="warning" role="status">OBS connection lost. Reconnecting… Check OBS directly until it returns.</p>}
      {(error || state.error || tab.error) && <p className="error" role="alert">{error || state.error || tab.error}</p>}
      {tab.moveButtons}
    </section>}
  </>;
}
