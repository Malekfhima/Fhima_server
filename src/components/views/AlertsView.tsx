import { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../../api/client';
import { AlertDto } from '../../api/types';
import { FeedbackState, RouteId } from '../../types/sentinel';
import { FeedbackBanner } from '../FeedbackBanner';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { errorMessage, useApiData } from '../../hooks/useApiData';
import { formatDateTimeFr } from '../../lib/format';

interface AlertsViewProps {
  onNavigate: (route: RouteId) => void;
  isAdmin?: boolean;
}

export function AlertsView({ onNavigate, isAdmin = true }: AlertsViewProps) {
  const alerts = useApiData(() => api.getAlertsWithHistory(true), []);
  const [ackingId, setAckingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const acknowledge = async (alert: AlertDto) => {
    setAckingId(alert.id);
    setFeedback(null);
    try {
      await api.acknowledgeAlert(alert.id);
      setFeedback({ tone: 'success', message: `Alerte « ${alert.title} » acquittée.` });
      alerts.reload();
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setAckingId(null);
    }
  };

  const list = alerts.data ?? [];
  const activeAlerts = list.filter((a) => !a.acknowledged);
  const ackAlerts = list.filter((a) => a.acknowledged);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Alertes
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Événements actifs et historique des acquittements.
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={alerts.reload}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-md hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high whitespace-nowrap"
          >
            Actualiser
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-md hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high whitespace-nowrap"
          >
            Configurer les seuils
          </button>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      {alerts.loading && !alerts.data ? (
        <LoadingState label="Chargement des alertes…" />
      ) : alerts.error ? (
        <ErrorState message={alerts.error} onRetry={alerts.reload} />
      ) : list.length === 0 ? (
        <EmptyState message="Aucune alerte enregistrée pour le moment." />
      ) : (
        <>
          <section className="flex flex-col gap-gutter-sm">
            <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
              Alertes actives ({activeAlerts.length})
            </h2>

            {activeAlerts.length === 0 ? (
              <div className="p-gutter-lg rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex items-center gap-gutter-sm text-success">
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                  Aucune alerte active.
                </span>
              </div>
            ) : (
              activeAlerts.map((alert) => {
                const isError = alert.severity === 'error';
                const busy = ackingId === alert.id;
                return (
                  <article
                    key={alert.id}
                    role="alert"
                    className={`p-gutter-md rounded border flex flex-wrap items-center justify-between gap-gutter-md ${
                      isError
                        ? 'bg-light-error-container dark:bg-dark-error-container border-danger/50 text-light-on-error-container dark:text-dark-on-error-container'
                        : 'bg-light-warning-container dark:bg-dark-warning-container border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container'
                    }`}
                  >
                    <div className="flex items-start gap-gutter-sm min-w-0">
                      {isError ? (
                        <XCircle className="w-5 h-5 text-danger shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <AlertTriangle
                          className="w-5 h-5 text-warning shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                      <div className="flex flex-col gap-gutter-xs min-w-0">
                        <span className="font-title text-title-sm">{alert.title}</span>
                        <span className="font-body text-body-sm opacity-90 break-words">
                          {alert.description}
                        </span>
                        <span className="font-mono text-mono-sm opacity-80">
                          {alert.source} · {formatDateTimeFr(alert.timestamp)}
                        </span>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex flex-wrap items-center gap-gutter-xs shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void acknowledge(alert)}
                          className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1.5 rounded bg-light-surface-container/70 dark:bg-dark-surface-container/70 border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container dark:hover:bg-dark-surface-container whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{busy ? 'Acquittement…' : 'Acquitter'}</span>
                        </button>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </section>

          {ackAlerts.length > 0 && (
            <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                Historique acquitté ({ackAlerts.length})
              </h2>
              <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {ackAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {alert.title}
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {alert.source} · {formatDateTimeFr(alert.timestamp)}
                        {alert.acked_at ? ` · acquittée le ${formatDateTimeFr(alert.acked_at)}` : ''}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Acquittée</span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
