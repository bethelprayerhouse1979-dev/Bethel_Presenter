import { useEffect, useState } from 'react';
import { isStageMinutes, isStageNext, isStageOutput, isTimerMode } from '../shared/stage';
import type { StageStart, StageState } from '../shared/stage';

const key = 'bethel-presenter-stage';
const defaults: StageStart = { output: 'link', next: 'stanza', mode: 'down', minutes: 30 };

export const stageMessage = (reason: unknown) =>
  (reason instanceof Error ? reason.message : String(reason)).replace(/^Error invoking remote method '[^']+': (?:[A-Za-z]*Error: )?/, '');

// Only the choices are remembered. Stage view itself always starts off.
export function stagePreferences(): StageStart {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (!value || typeof value !== 'object') return defaults;
    return {
      output: 'output' in value && isStageOutput(value.output) ? value.output : defaults.output,
      next: 'next' in value && isStageNext(value.next) ? value.next : defaults.next,
      mode: 'mode' in value && isTimerMode(value.mode) ? value.mode : defaults.mode,
      minutes: 'minutes' in value && isStageMinutes(value.minutes) ? value.minutes : defaults.minutes,
    };
  } catch (error) { console.error('Stage preferences could not be loaded:', error); return defaults; }
}
export function saveStagePreferences(change: Partial<StageStart>): void {
  try { localStorage.setItem(key, JSON.stringify({ ...stagePreferences(), ...change })); }
  catch (error) { console.error('Stage preferences could not be saved:', error); }
}

export function useStage() {
  const [state, setState] = useState<StageState | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let received = false;
    const unsubscribe = window.presenter.onStageChanged((next) => { received = true; if (active) setState(next); });
    window.presenter.getStage().then((next) => { if (active && !received) setState(next); })
      .catch((reason: unknown) => { if (active) setError(`Could not load Stage view: ${stageMessage(reason)}`); });
    return () => { active = false; unsubscribe(); };
  }, []);
  async function run(task: () => Promise<StageState>): Promise<boolean> {
    setError('');
    try { await task(); return true; } catch (reason) { setError(stageMessage(reason)); return false; }
  }
  return { state, error, setError, run };
}
