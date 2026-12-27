import { useCallback, useEffect, useState } from 'react';
import type { ProjectionState } from '../shared/display';

export function useProjection() {
  const [projection, setProjection] = useState<ProjectionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const accept = useCallback((next: ProjectionState) => {
    setProjection((current) => !current || next.version >= current.version ? next : current);
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = window.presenter.onProjectionChanged(accept);
    void window.presenter.getProjection().then((state) => {
      if (active) accept(state);
    }).catch((failure: unknown) => {
      if (active) setError(`Could not read output state: ${failure instanceof Error ? failure.message : String(failure)}`);
    });
    return () => { active = false; unsubscribe(); };
  }, [accept]);

  return { projection, error, accept };
}
