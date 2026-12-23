import { useState } from 'react';
import { CheckCircle2, Cpu, RotateCw, Terminal, X, XCircle, AlertTriangle } from 'lucide-react';
import { api } from '../../api/client';
import { LogsDto, ServiceDto } from '../../api/types';
import { FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { errorMessage, useApiData } from '../../hooks/useApiData';

function statusLabel(status: string): string {
  if (status === 'active') return 'Actif';
  if (status === 'inactive') return 'Inactif';
  if (status === 'degraded') return 'Dégradé';
  if (status === 'unavailable') return 'Indisponible';
  return status || 'Inconnu';
}

export function ServicesView({ isAdmin = true }: { isAdmin?: boolean }) {
  const services = useApiData(api.getServices, []);
  const [pendingService, setPendingService] = useState<ServiceDto | null>(null);
  const [restarting, setRestarting] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [logs, setLogs] = useState<{
    service: ServiceDto;
    loading: boolean;
    error: string | null;
    data: LogsDto | null;
  } | null>(null);

  const openLogs = async (service: ServiceDto) => {
    setLogs({ service, loading: true, error: null, data: null });
    try {
      const data = await api.getServiceLogs(service.id, 100);
      setLogs({ service, loading: false, error: null, data });
    } catch (err: unknown) {
      setLogs({ service, loading: false, error: errorMessage(err), data: null });
    }
  };

  const restart = async (service: ServiceDto) => {
    setRestarting(service.id);
    setFeedback(null);
    try {
      await api.restartService(service.id);
      setFeedback({ tone: 'success', message: `Service ${service.unit} redémarré.` });
      services.reload();
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setRestarting(null);
    }
  };

  const list = services.data ?? [];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Services système
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Unités systemd autorisées : état, redémarrage confirmé et journaux.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Cpu className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          <span>
            {services.data ? `systemd · ${list.length} unité(s) suivie(s)` : 'API /api/v1/services'}
          </span>
        </span>
      </div>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      {services.loading && !services.data ? (
        <LoadingState label="Chargement de l’état des services…" />
      ) : services.error ? (
        <ErrorState message={services.error} onRetry={services.reload} />
      ) : list.length === 0 ? (
        <EmptyState message="Aucun service autorisé n’est configuré sur cet hôte." />
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          {list.map((svc) => {
            const isActive = svc.status === 'active';
            const isUnavailable = svc.status === 'unavailable';
            const busy = restarting === svc.id;
            return (
              <article
                key={svc.id}
                className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md"
              >
                <header className="flex items-start justify-between gap-gutter-sm">
                  <div className="flex flex-col gap-gutter-xs min-w-0">
                    <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                      {svc.name}
                    </span>
                    <span className="font-mono text-mono-sm text-accent">{svc.unit}</span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-gutter-xs font-label text-label-sm shrink-0 ${
                      isActive
                        ? 'text-success'
                        : svc.status === 'degraded'
                          ? 'text-warning'
                          : 'text-danger'
                    }`}
                  >
                    {isActive ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : svc.status === 'degraded' ? (
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{statusLabel(svc.status)}</span>
                  </span>
                </header>

                {svc.description && (
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {svc.description}
                  </p>
                )}

                {svc.note && (
                  <p className="font-body text-body-sm text-warning break-words">
                    Note : {svc.note}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
                  <div className="flex flex-wrap items-center gap-gutter-md font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <span>Uptime : {svc.uptime}</span>
                    <span>RAM : {svc.memory}</span>
                    <span>
                      {svc.sub_state || svc.active_state} · {svc.enabled ? 'activé' : 'désactivé'}
                    </span>
                  </div>

                  <div className="flex items-center gap-gutter-xs">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => void openLogs(svc)}
                        className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high whitespace-nowrap"
                      >
                        <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Journaux</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isUnavailable || busy || !isAdmin}
                      title={
                        !isAdmin
                          ? 'Réservé à un administrateur'
                          : isUnavailable
                            ? 'Redémarrage impossible : état systemd indisponible'
                            : busy
                              ? 'Redémarrage en cours'
                              : `Redémarrer ${svc.unit}`
                      }
                      onClick={() => setPendingService(svc)}
                      className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{busy ? 'Redémarrage…' : 'Redémarrer'}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {logs && (
        <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <div className="flex flex-col min-w-0">
              <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                Journaux · <span className="font-mono">{logs.service.unit}</span>
              </h2>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                GET /api/v1/services/{logs.service.id}/logs?lines=100
              </span>
            </div>
            <div className="flex items-center gap-gutter-xs shrink-0">
              <button
                type="button"
                onClick={() => void openLogs(logs.service)}
                className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high"
              >
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Actualiser</span>
              </button>
              <button
                type="button"
                onClick={() => setLogs(null)}
                aria-label="Fermer les journaux"
                className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </header>
          {logs.loading ? (
            <LoadingState label="Chargement des journaux…" />
          ) : logs.error ? (
            <ErrorState message={logs.error} onRetry={() => void openLogs(logs.service)} />
          ) : logs.data && logs.data.lines.length > 0 ? (
            <pre className="max-h-80 overflow-auto p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-sm whitespace-pre-wrap break-words text-light-on-surface dark:text-dark-on-surface">
              {logs.data.lines.join('\n')}
            </pre>
          ) : (
            <EmptyState message="Aucune ligne de journal pour ce service." />
          )}
        </section>
      )}

      <ConfirmModal
        open={pendingService !== null}
        icon={<RotateCw className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />}
        title="Redémarrer le service systemd ?"
        target={pendingService?.unit ?? ''}
        consequence="Conséquence : l'unité sera redémarrée immédiatement. Les connexions actives gérées par ce service peuvent être brièvement interrompues. L'action sera inscrite au journal d'audit."
        confirmLabel="Confirmer le redémarrage"
        onConfirm={() => {
          if (pendingService) {
            const target = pendingService;
            setPendingService(null);
            void restart(target);
          }
        }}
        onClose={() => setPendingService(null)}
      />
    </>
  );
}
