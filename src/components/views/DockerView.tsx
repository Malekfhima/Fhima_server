import { useMemo, useState } from 'react';
import {
  Boxes,
  CheckCircle2,
  Play,
  RotateCw,
  Search,
  Square,
  XCircle,
} from 'lucide-react';
import { DockerContainer, FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';

interface DockerViewProps {
  containers: DockerContainer[];
  feedback: FeedbackState | null;
  onClearFeedback: () => void;
  onContainerAction: (containerId: string, action: 'start' | 'restart' | 'stop') => void;
}

export function DockerView({
  containers,
  feedback,
  onClearFeedback,
  onContainerAction,
}: DockerViewProps) {
  const [filter, setFilter] = useState<'all' | 'running' | 'exited'>('all');
  const [query, setQuery] = useState('');
  const [pendingAction, setPendingAction] = useState<{
    container: DockerContainer;
    action: 'start' | 'restart' | 'stop';
  } | null>(null);

  const runningCount = containers.filter((c) => c.status === 'running').length;
  const exitedCount = containers.filter((c) => c.status === 'exited').length;

  const filtered = useMemo(() => {
    return containers.filter((c) => {
      if (filter !== 'all' && c.status !== filter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return c.name.toLowerCase().includes(q) || c.image.toLowerCase().includes(q);
      }
      return true;
    });
  }, [containers, filter, query]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Docker
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            État des conteneurs applicatifs et actions unitaires avec confirmation et audit.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Boxes className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          <span>Docker Engine 27.3.1 · bridge_media</span>
        </span>
      </div>

      <FeedbackBanner feedback={feedback} onClose={onClearFeedback} />

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
        <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Conteneurs déclarés
          </span>
          <span className="font-mono text-mono-lg tabular-nums">{containers.length}</span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Compose géré localement
          </span>
        </article>
        <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            En exécution
          </span>
          <span className="font-mono text-mono-lg tabular-nums text-success">{runningCount}</span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Healthcheck actif
          </span>
        </article>
        <article
          className={`p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border flex flex-col gap-gutter-xs ${
            exitedCount > 0 ? 'border-danger/50' : 'border-light-outline dark:border-dark-outline'
          }`}
        >
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Arrêtés
          </span>
          <span
            className={`font-mono text-mono-lg tabular-nums ${
              exitedCount > 0 ? 'text-danger' : 'text-light-on-surface dark:text-dark-on-surface'
            }`}
          >
            {exitedCount}
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {exitedCount > 0 ? 'Intervention recommandée' : 'Aucune anomalie'}
          </span>
        </article>
      </section>

      <section className="rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline overflow-hidden">
        <div className="p-gutter-md border-b border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="inline-flex items-center p-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
            {(
              [
                { id: 'all', label: `Tous (${containers.length})` },
                { id: 'running', label: `Actifs (${runningCount})` },
                { id: 'exited', label: `Arrêtés (${exitedCount})` },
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
              placeholder="Filtrer par nom ou image..."
              className="pl-8 pr-3 py-1.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant font-body text-body-sm focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                <th className="px-gutter-md py-gutter-sm">Conteneur</th>
                <th className="px-gutter-md py-gutter-sm">État</th>
                <th className="px-gutter-md py-gutter-sm">CPU</th>
                <th className="px-gutter-md py-gutter-sm">Mémoire</th>
                <th className="px-gutter-md py-gutter-sm">Ports</th>
                <th className="px-gutter-md py-gutter-sm text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    Aucun conteneur ne correspond à ce filtre.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const isRunning = c.status === 'running';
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
                        {isRunning ? (
                          <div className="flex flex-col">
                            <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Actif</span>
                            </span>
                            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                              {c.uptime}
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-col">
                            <span className="inline-flex items-center gap-gutter-xs text-danger font-label text-label-sm">
                              <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                Arrêté {c.exitCode ? `(code ${c.exitCode})` : ''}
                              </span>
                            </span>
                            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {c.note ?? c.uptime}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-gutter-md py-gutter-sm tabular-nums whitespace-nowrap">
                        {c.cpu}
                      </td>
                      <td className="px-gutter-md py-gutter-sm tabular-nums whitespace-nowrap">
                        {c.memory}
                      </td>
                      <td className="px-gutter-md py-gutter-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                        {c.ports}
                      </td>
                      <td className="px-gutter-md py-gutter-sm text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-gutter-xs">
                          {isRunning ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setPendingAction({ container: c, action: 'restart' })}
                                aria-label={`Redémarrer ${c.name}`}
                                className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
                              >
                                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingAction({ container: c, action: 'stop' })}
                                aria-label={`Arrêter ${c.name}`}
                                className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-danger hover:bg-light-error-container dark:hover:bg-dark-error-container"
                              >
                                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingAction({ container: c, action: 'start' })}
                              className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm hover:opacity-90"
                            >
                              <Play className="w-3 h-3" aria-hidden="true" />
                              <span>Démarrer</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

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
            onContainerAction(pendingAction.container.id, pendingAction.action);
            setPendingAction(null);
          }
        }}
        onClose={() => setPendingAction(null)}
      />
    </>
  );
}
