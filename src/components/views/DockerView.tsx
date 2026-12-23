import { useMemo, useState } from 'react';
import {
  Boxes,
  CheckCircle2,
  FileText,
  Play,
  RotateCw,
  Search,
  Square,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../api/client';
import { DockerContainerAction, DockerContainerDto, LogsDto } from '../../api/types';
import { FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { errorMessage, useApiData } from '../../hooks/useApiData';
import { formatBytesFr, formatNumberFr } from '../../lib/format';

const ACTION_LABELS: Record<DockerContainerAction, string> = {
  start: 'démarré',
  stop: 'arrêté',
  restart: 'redémarré',
};

export function DockerView({ isAdmin = true }: { isAdmin?: boolean }) {
  const stacks = useApiData(api.getDockerStacks, []);
  const [filter, setFilter] = useState<'all' | 'running' | 'exited'>('all');
  const [query, setQuery] = useState('');
  const [pendingAction, setPendingAction] = useState<{
    container: DockerContainerDto;
    action: DockerContainerAction;
  } | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [logs, setLogs] = useState<{
    container: DockerContainerDto;
    loading: boolean;
    error: string | null;
    data: LogsDto | null;
  } | null>(null);

  const allContainers = useMemo(
    () => (stacks.data?.data ?? []).flatMap((stack) => stack.containers),
    [stacks.data]
  );
  const runningCount = allContainers.filter((c) => c.status === 'running').length;
  const exitedCount = allContainers.length - runningCount;
  const containerCount = allContainers.length;

  const filteredStacks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (stacks.data?.data ?? [])
      .map((stack) => ({
        ...stack,
        containers: stack.containers.filter((c) => {
          if (filter === 'running' && c.status !== 'running') return false;
          if (filter === 'exited' && c.status === 'running') return false;
          if (q) {
            return (
              c.name.toLowerCase().includes(q) ||
              c.image.toLowerCase().includes(q) ||
              stack.name.toLowerCase().includes(q)
            );
          }
          return true;
        }),
      }))
      .filter((stack) => stack.containers.length > 0);
  }, [stacks.data, filter, query]);

  const openLogs = async (container: DockerContainerDto) => {
    setLogs({ container, loading: true, error: null, data: null });
    try {
      const data = await api.getDockerLogs(container.id, 100);
      setLogs({ container, loading: false, error: null, data });
    } catch (err: unknown) {
      setLogs({ container, loading: false, error: errorMessage(err), data: null });
    }
  };

  const runAction = async (container: DockerContainerDto, action: DockerContainerAction) => {
    setActingId(container.id);
    setFeedback(null);
    try {
      await api.dockerContainerAction(container.id, action, true);
      setFeedback({
        tone: 'success',
        message: `Conteneur ${container.name} ${ACTION_LABELS[action]}.`,
      });
      stacks.reload();
      if (logs?.container.id === container.id) setLogs(null);
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setActingId(null);
    }
  };

  const filteredCount = filteredStacks.reduce((sum, s) => sum + s.containers.length, 0);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Docker
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Conteneurs groupés par stack Compose. Actions unitaires avec confirmation et audit.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Boxes className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          <span>
            {stacks.data?.meta
              ? `${String(stacks.data.meta.stacks ?? '—')} stack(s) · ${String(stacks.data.meta.total ?? '—')} conteneur(s)`
              : 'API /api/v1/docker/stacks'}
          </span>
        </span>
      </div>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      {stacks.loading && !stacks.data ? (
        <LoadingState label="Chargement des conteneurs…" />
      ) : stacks.error ? (
        <ErrorState message={stacks.error} onRetry={stacks.reload} />
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Conteneurs
              </span>
              <span className="font-mono text-mono-lg tabular-nums">{containerCount}</span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Toutes stacks confondues
              </span>
            </article>
            <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                En exécution
              </span>
              <span className="font-mono text-mono-lg tabular-nums text-success">
                {runningCount}
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                État running
              </span>
            </article>
            <article
              className={`p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border flex flex-col gap-gutter-xs ${
                exitedCount > 0
                  ? 'border-danger/50'
                  : 'border-light-outline dark:border-dark-outline'
              }`}
            >
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Hors exécution
              </span>
              <span
                className={`font-mono text-mono-lg tabular-nums ${
                  exitedCount > 0
                    ? 'text-danger'
                    : 'text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                {exitedCount}
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Arrêtés, en pause ou en erreur
              </span>
            </article>
          </section>

          <section className="rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline overflow-hidden">
            <div className="p-gutter-md border-b border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="inline-flex items-center p-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
                {(
                  [
                    { id: 'all', label: `Tous (${containerCount})` },
                    { id: 'running', label: `Actifs (${runningCount})` },
                    { id: 'exited', label: `Hors exécution (${exitedCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={filter === tab.id}
                    onClick={() => setFilter(tab.id)}
                    className={`px-gutter-sm py-gutter-xs rounded font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                      filter === tab.id
                        ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search
                  className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filtrer par nom, image ou stack…"
                  aria-label="Filtrer les conteneurs"
                  className="pl-8 pr-3 py-1.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant font-body text-body-sm focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            {filteredCount === 0 ? (
              <div className="p-gutter-md">
                <EmptyState
                  message={
                    containerCount === 0
                      ? 'Aucun conteneur trouvé sur cet hôte.'
                      : 'Aucun conteneur ne correspond à ce filtre.'
                  }
                />
              </div>
            ) : (
              <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {filteredStacks.map((stack) => (
                  <div key={stack.name}>
                    <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low dark:bg-dark-surface-container-low flex flex-wrap items-center justify-between gap-gutter-sm">
                      <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                        {stack.name}
                        <span className="ml-gutter-xs font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          ({stack.containers.length})
                        </span>
                      </span>
                      {!stack.allowed && (
                        <span className="font-label text-label-sm text-warning">
                          Stack non autorisée : actions désactivées
                        </span>
                      )}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                            <th className="px-gutter-md py-gutter-sm">Conteneur</th>
                            <th className="px-gutter-md py-gutter-sm">État</th>
                            <th className="px-gutter-md py-gutter-sm">CPU</th>
                            <th className="px-gutter-md py-gutter-sm">Mémoire</th>
                            <th className="px-gutter-md py-gutter-sm">Ports</th>
                            <th className="px-gutter-md py-gutter-sm text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                          {stack.containers.map((c) => {
                            const isRunning = c.status === 'running';
                            const busy = actingId === c.id;
                            const disabled = busy || !c.allowed || !isAdmin;
                            const disabledHint = !isAdmin
                              ? 'Réservé à un administrateur'
                              : !c.allowed
                                ? 'Stack non autorisée pour cette action'
                                : busy
                                  ? 'Action en cours'
                                  : undefined;
                            return (
                              <tr
                                key={c.id}
                                className={`hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change ${
                                  !isRunning
                                    ? 'bg-light-error-container/15 dark:bg-dark-error-container/15'
                                    : ''
                                }`}
                              >
                                <td className="px-gutter-md py-gutter-sm">
                                  <div className="flex flex-col">
                                    <span className="text-light-on-surface dark:text-dark-on-surface font-medium">
                                      {c.name}
                                    </span>
                                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant truncate max-w-[280px]">
                                      {c.image}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                                  <div className="flex flex-col">
                                    <span
                                      className={`inline-flex items-center gap-gutter-xs font-label text-label-sm ${
                                        isRunning ? 'text-success' : 'text-danger'
                                      }`}
                                    >
                                      {isRunning ? (
                                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                      ) : (
                                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                      )}
                                      <span>{isRunning ? 'Actif' : c.status_text || c.status}</span>
                                    </span>
                                    {c.health && (
                                      <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                        Santé : {c.health}
                                      </span>
                                    )}
                                    {c.status_text && (
                                      <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                        {c.status_text}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-gutter-md py-gutter-sm tabular-nums whitespace-nowrap">
                                  {formatNumberFr(c.cpu_pct)} %
                                </td>
                                <td className="px-gutter-md py-gutter-sm tabular-nums whitespace-nowrap">
                                  {formatBytesFr(c.mem_used_bytes)}
                                  {c.mem_limit_bytes > 0
                                    ? ` / ${formatBytesFr(c.mem_limit_bytes)}`
                                    : ''}
                                </td>
                                <td className="px-gutter-md py-gutter-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                                  {c.ports.length > 0 ? c.ports.join(', ') : '—'}
                                </td>
                                <td className="px-gutter-md py-gutter-sm text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-gutter-xs">
                                    {isAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => void openLogs(c)}
                                        aria-label={`Journaux de ${c.name}`}
                                        title="Voir les journaux"
                                        className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
                                      >
                                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                      </button>
                                    )}
                                    {isRunning ? (
                                      <>
                                        <button
                                          type="button"
                                          disabled={disabled}
                                          title={disabledHint ?? `Redémarrer ${c.name}`}
                                          aria-label={`Redémarrer ${c.name}`}
                                          onClick={() => setPendingAction({ container: c, action: 'restart' })}
                                          className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container disabled:opacity-40 disabled:cursor-not-allowed"
                                        >
                                          <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={disabled}
                                          title={disabledHint ?? `Arrêter ${c.name}`}
                                          aria-label={`Arrêter ${c.name}`}
                                          onClick={() => setPendingAction({ container: c, action: 'stop' })}
                                          className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-danger hover:bg-light-error-container dark:hover:bg-dark-error-container disabled:opacity-40 disabled:cursor-not-allowed"
                                        >
                                          <Square className="w-3.5 h-3.5" aria-hidden="true" />
                                        </button>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={disabled}
                                        title={disabledHint ?? `Démarrer ${c.name}`}
                                        onClick={() => setPendingAction({ container: c, action: 'start' })}
                                        className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
                                      >
                                        <Play className="w-3 h-3" aria-hidden="true" />
                                        <span>Démarrer</span>
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {logs && (
            <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">
              <header className="flex items-center justify-between gap-gutter-sm">
                <div className="flex flex-col min-w-0">
                  <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                    Journaux · <span className="font-mono">{logs.container.name}</span>
                  </h2>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    GET /api/v1/docker/containers/{logs.container.id}/logs?tail=100
                  </span>
                </div>
                <div className="flex items-center gap-gutter-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => void openLogs(logs.container)}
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
                <ErrorState message={logs.error} onRetry={() => void openLogs(logs.container)} />
              ) : logs.data && logs.data.lines.length > 0 ? (
                <pre className="max-h-80 overflow-auto p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-sm whitespace-pre-wrap break-words text-light-on-surface dark:text-dark-on-surface">
                  {logs.data.lines.join('\n')}
                </pre>
              ) : (
                <EmptyState message="Aucune ligne de journal pour ce conteneur." />
              )}
            </section>
          )}
        </>
      )}

      <ConfirmModal
        open={pendingAction !== null}
        icon={
          pendingAction?.action === 'stop' ? (
            <Square className="w-5 h-5 text-danger shrink-0" aria-hidden="true" />
          ) : pendingAction?.action === 'start' ? (
            <Play className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />
          ) : (
            <RotateCw className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />
          )
        }
        title={
          pendingAction?.action === 'stop'
            ? 'Arrêter le conteneur ?'
            : pendingAction?.action === 'start'
              ? 'Démarrer le conteneur ?'
              : 'Redémarrer le conteneur ?'
        }
        target={pendingAction?.container.name ?? ''}
        consequence={
          pendingAction?.action === 'stop'
            ? "Conséquence : le service associé deviendra indisponible jusqu'au prochain démarrage manuel. L'action sera inscrite au journal d'audit."
            : "Conséquence : brève interruption de quelques secondes pendant la réinitialisation du processus. Les données sur volume persistant sont préservées."
        }
        confirmLabel={
          pendingAction?.action === 'stop'
            ? "Confirmer l'arrêt"
            : pendingAction?.action === 'start'
              ? 'Confirmer le démarrage'
              : 'Confirmer le redémarrage'
        }
        tone={pendingAction?.action === 'stop' ? 'danger' : 'primary'}
        onConfirm={() => {
          if (pendingAction) {
            const { container, action } = pendingAction;
            setPendingAction(null);
            void runAction(container, action);
          }
        }}
        onClose={() => setPendingAction(null)}
      />
    </>
  );
}
