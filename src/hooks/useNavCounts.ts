import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';

export interface NavCounts {
  alerts: number | null;
  updates: number | null;
  containers: number | null;
  services: number | null;
}

const EMPTY_COUNTS: NavCounts = { alerts: null, updates: null, containers: null, services: null };
const REFRESH_MS = 60000;

/**
 * Compteurs réels pour la navigation (alertes actives, mises à jour,
 * conteneurs, services). Une source en erreur reste à null : aucune valeur
 * inventée n'est affichée.
 */
export function useNavCounts(enabled: boolean): NavCounts & { refresh: () => void } {
  const [counts, setCounts] = useState<NavCounts>(EMPTY_COUNTS);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!enabled) {
      setCounts(EMPTY_COUNTS);
      return undefined;
    }
    const interval = window.setInterval(refresh, REFRESH_MS);
    return () => window.clearInterval(interval);
  }, [enabled, refresh]);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;

    const load = async () => {
      const [alertsRes, updatesRes, stacksRes, servicesRes] = await Promise.allSettled([
        api.getAlerts(),
        api.getUpdates(),
        api.getDockerStacks(false),
        api.getServices(),
      ]);
      if (cancelled) return;

      setCounts({
        alerts: alertsRes.status === 'fulfilled' ? alertsRes.value.length : null,
        updates: updatesRes.status === 'fulfilled' ? updatesRes.value.packages.length : null,
        containers:
          stacksRes.status === 'fulfilled'
            ? typeof stacksRes.value.meta?.total === 'number'
              ? stacksRes.value.meta.total
              : stacksRes.value.data.reduce((sum, stack) => sum + stack.containers.length, 0)
            : null,
        services: servicesRes.status === 'fulfilled' ? servicesRes.value.length : null,
      });
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [enabled, tick]);

  return { ...counts, refresh };
}
