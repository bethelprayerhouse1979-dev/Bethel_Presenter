import { useEffect, useState } from 'react';
import type { ProjectionState, RecoveryOffer } from '../shared/display';

export function RecoveryBar({ busy, perform, chooseScreen }: {
  busy: boolean; perform: (action: () => Promise<ProjectionState>) => Promise<boolean>; chooseScreen: () => void;
}) {
  const [offer, setOffer] = useState<RecoveryOffer | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let request = 0;
    const load = () => {
      const current = ++request;
      window.presenter.getRecovery().then((next) => { if (current === request) { setOffer(next); setError(''); } })
        .catch((reason: unknown) => { if (current === request) setError(`Could not check for unfinished output: ${String(reason)}`); });
    };
    const stop = window.presenter.onRecoveryChanged(load), stopDisplays = window.presenter.onDisplaysChanged(load);
    load();
    return () => { request = -1; stop(); stopDisplays(); };
  }, []);
  if (error) return <div className="recovery-bar" role="status"><p>{error}</p></div>;
  if (!offer) return null;
  const when = new Date(offer.savedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const where = offer.screen === 'none' ? 'without a projector' : offer.screen === 'connected' ? `on ${offer.screenLabel}` : 'on a screen that is not connected now';
  return <section className="recovery-bar" aria-label="Restore last output">
    <p><strong>Output ended without being stopped.</strong> <span>{offer.title}</span> was {offer.status === 'live' ? 'Live' : 'ready but blanked'} {where} at {when}.</p>
    <div>
      <button type="button" className="button button-primary compact" disabled={busy} onClick={() => void perform(async () => {
        const state = await window.presenter.restoreRecovery();
        if (state.status === 'stopped') chooseScreen();
        return state;
      })}>{offer.screen === 'missing' ? 'Restore and choose screen' : 'Restore'}</button>
      <button type="button" className="button button-outline compact" disabled={busy}
        onClick={() => { window.presenter.dismissRecovery().then(() => setOffer(null)).catch((reason: unknown) => setError(String(reason))); }}>Dismiss</button>
    </div>
  </section>;
}
