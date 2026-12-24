import { useEffect } from 'react';

/** Relance `reload` à intervalle régulier, uniquement quand l'onglet est visible. */
export function useAutoRefresh(reload: () => void, intervalMs: number): void {
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [reload, intervalMs]);
}
