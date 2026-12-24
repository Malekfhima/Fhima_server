import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { MetricsSnapshot } from '../api/types';

export interface LivePoint {
  t: number;
  cpu_pct: number;
  ram_pct: number;
  rx_bps: number;
  tx_bps: number;
}

export type StreamStatus = 'connecting' | 'live' | 'error';

/** Nombre de points conservés pour les courbes « direct » (~5 min à 5 s par point). */
export const MAX_LIVE_POINTS = 60;
const RETRY_MS = 5000;

export interface MetricsStream {
  snapshot: MetricsSnapshot | null;
  points: LivePoint[];
  status: StreamStatus;
  lastUpdateAt: number | null;
  reconnect: () => void;
}

/**
 * Flux SSE /api/v1/events/metrics.
 * Le cookie de session est envoyé automatiquement (même origine).
 * En cas d'erreur, une requête GET /metrics/current sert de repli et détecte
 * une session expirée (401 AUTH_REQUIRED déclenche l'écran de connexion).
 */
export function useMetricsStream(enabled: boolean): MetricsStream {
  const [snapshot, setSnapshot] = useState<MetricsSnapshot | null>(null);
  const [points, setPoints] = useState<LivePoint[]>([]);
  const [status, setStatus] = useState<StreamStatus>('connecting');
  const [lastUpdateAt, setLastUpdateAt] = useState<number | null>(null);
  const [generation, setGeneration] = useState(0);
  const lastProbeRef = useRef(0);

  const applySnapshot = useCallback((snap: MetricsSnapshot) => {
    setSnapshot(snap);
    setStatus('live');
    const now = Date.now();
    setLastUpdateAt(now);
    setPoints((prev) =>
      [
        ...prev,
        {
          t: now,
          cpu_pct: snap.cpu.pct,
          ram_pct: snap.memory.ram_pct,
          rx_bps: snap.network.rx_bps,
          tx_bps: snap.network.tx_bps,
        },
      ].slice(-MAX_LIVE_POINTS)
    );
  }, []);

  const reconnect = useCallback(() => {
    setGeneration((g) => g + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setStatus('connecting');
      setPoints([]);
      return;
    }

    let retryTimer: number | undefined;

    const source = new EventSource('/api/v1/events/metrics', { withCredentials: true });

    const handleMetrics = (event: MessageEvent<string>) => {
      try {
        applySnapshot(JSON.parse(event.data) as MetricsSnapshot);
      } catch {
        // Trame illisible ignorée ; la prochaine trame valide corrigera l'état.
      }
    };

    source.addEventListener('metrics', handleMetrics as EventListener);

    source.onerror = () => {
      setStatus('error');
      // Le navigateur relance seul une coupure réseau, mais pas une réponse HTTP en erreur.
      if (source.readyState === EventSource.CLOSED && retryTimer === undefined) {
        retryTimer = window.setTimeout(reconnect, RETRY_MS);
      }
      const now = Date.now();
      if (now - lastProbeRef.current > 10000) {
        lastProbeRef.current = now;
        api
          .getMetricsCurrent()
          .then((snap) => {
            setSnapshot(snap);
            setLastUpdateAt(Date.now());
          })
          .catch(() => {
            // 401 : le client API a déjà signalé la session expirée.
          });
      }
    };

    return () => {
      source.removeEventListener('metrics', handleMetrics as EventListener);
      source.close();
      window.clearTimeout(retryTimer);
    };
  }, [enabled, generation, applySnapshot, reconnect]);

  return { snapshot, points, status, lastUpdateAt, reconnect };
}
