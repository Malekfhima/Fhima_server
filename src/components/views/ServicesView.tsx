import { useCallback, useState } from 'react';
import { CheckCircle2, RotateCw, Terminal, XCircle, AlertTriangle } from 'lucide-react';
import { api } from '../../api/client';
import { LogsDto, ServiceDto } from '../../api/types';
import { FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';
import { LogsDialog } from '../LogsDialog';
import { PageHeader } from '../PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { errorMessage, useApiData } from '../../hooks/useApiData';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';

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

  useAutoRefresh(services.reload, 30000);
  const closeLogs = useCallback(() => setLogs(null), []);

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
      <PageHeader
        title="Services système"
        description={
          <>
            Unités systemd autorisées : état, redémarrage confirmé et journaux.
          </>
        }
        onRefresh={services.reload}
        refreshing={services.loading}
      />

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
        <LogsDialog
          name={logs.service.unit}
          loading={logs.loading}
          error={logs.error}
          data={logs.data}
          onReload={() => void openLogs(logs.service)}
          onClose={closeLogs}
        />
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
