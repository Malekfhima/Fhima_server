import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import {
  AlertDto,
  BackupRunDto,
  NotificationSettingsDto,
  SiteDto,
  UpdatesSummary,
} from '../api/types';

export interface OverviewSummary {
  alerts: AlertDto[] | null;
  updates: UpdatesSummary | null;
  lastBackup: BackupRunDto | null;
  sites: { items: SiteDto[]; status: string; warning?: string } | null;
  settings: NotificationSettingsDto | null;
  error: string | null;
  refresh: () => void;
}

const SUMMARY_REFRESH_MS = 30000;

/**
 * Données complémentaires de la vue d'ensemble : alertes actives, mises à jour,
 * dernière sauvegarde, sites surveillés, seuils configurés.
 * Chaque appel est indépendant : une source indisponible n'efface pas les autres.
 */
export function useOverviewSummary(enabled: boolean, refreshKey = 0): OverviewSummary {
  const [alerts, setAlerts] = useState<AlertDto[] | null>(null);
  const [updates, setUpdates] = useState<UpdatesSummary | null>(null);
  const [lastBackup, setLastBackup] = useState<BackupRunDto | null>(null);
  const [sites, setSites] = useState<OverviewSummary['sites']>(null);
  const [settings, setSettings] = useState<NotificationSettingsDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!enabled) {
      setAlerts(null);
      setUpdates(null);
      setLastBackup(null);
      setSites(null);
      setSettings(null);
      setError(null);
      return;
    }

    const interval = window.setInterval(() => setTick((n) => n + 1), SUMMARY_REFRESH_MS);
    return () => window.clearInterval(interval);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const load = async () => {
      const [alertsRes, updatesRes, backupRes, sitesRes, settingsRes] = await Promise.allSettled([
        api.getAlerts(),
        api.getUpdates(),
        api.getLastBackupRun(),
        api.getSites(),
        api.getNotificationSettings(),
      ]);
      if (cancelled) return;

      let firstError: string | null = null;
      const noteError = (result: PromiseSettledResult<unknown>) => {
        if (result.status === 'rejected' && !firstError) {
          const reason = result.reason as { message?: string } | undefined;
          firstError = reason?.message ?? 'Erreur API.';
        }
      };

      if (alertsRes.status === 'fulfilled') setAlerts(alertsRes.value);
      noteError(alertsRes);
      if (updatesRes.status === 'fulfilled') setUpdates(updatesRes.value);
      noteError(updatesRes);
      if (backupRes.status === 'fulfilled') setLastBackup(backupRes.value);
      noteError(backupRes);
      if (sitesRes.status === 'fulfilled') {
        setSites({
          items: sitesRes.value.data,
          status: String(sitesRes.value.meta?.status ?? 'ok'),
          warning: sitesRes.value.meta?.warning,
        });
      }
      noteError(sitesRes);
      if (settingsRes.status === 'fulfilled') setSettings(settingsRes.value);
      noteError(settingsRes);

      setError(firstError);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [enabled, tick, refreshKey]);

  return { alerts, updates, lastBackup, sites, settings, error, refresh };
}
