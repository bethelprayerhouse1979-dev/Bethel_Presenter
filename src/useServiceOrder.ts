import { useEffect, useState } from 'react';
import type { ServiceOrder } from '../shared/serviceOrder';

export function useServiceOrder() {
  const [order, setOrder] = useState<ServiceOrder | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true, updated = false;
    const stop = window.presenter.onServiceOrderChanged((next) => { updated = true; setOrder(next); setError(''); });
    window.presenter.getServiceOrder().then((next) => { if (active && !updated) setOrder(next); })
      .catch((reason: unknown) => { if (active) setError(`Service order: ${reason instanceof Error ? reason.message : String(reason)}`); });
    return () => { active = false; stop(); };
  }, []);
  return { order, error };
}
