import { useCallback, useEffect, useRef, useState } from 'react';
import type { ObsAction, ObsControlState } from '../shared/obsControl';

export function obsMessage(reason: unknown): string {
  return (reason instanceof Error ? reason.message : String(reason)).replace(/^Error invoking remote method '[^']+': (?:[A-Za-z]*Error: )?/, '');
}

export function useObsControl() {
  const [state, setState] = useState<ObsControlState | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    let active = true;
    let received = false;
    const unsubscribe = window.presenter.onObsControlChanged((next) => { received = true; if (active) setState(next); });
    window.presenter.getObsControl().then((next) => { if (active && !received) setState(next); })
      .catch((reason: unknown) => { if (active) setError(`Could not load the OBS connection: ${obsMessage(reason)}`); });
    return () => { active = false; unsubscribe(); };
  }, []);

  const run = useCallback(async (task: () => Promise<unknown>): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(true); setError('');
    try { await task(); return true; }
    catch (reason) { setError(obsMessage(reason)); return false; }
    finally { busyRef.current = false; setBusy(false); }
  }, []);
  const act = useCallback((action: ObsAction) => run(() => window.presenter.obsAction(action)), [run]);

  return { state, error, setError, busy, run, act };
}

export const connectionLabels: Record<ObsControlState['connection'], string> = {
  disconnected: 'Not connected', connecting: 'Connecting…', connected: 'Connected', reconnecting: 'Reconnecting…',
};
