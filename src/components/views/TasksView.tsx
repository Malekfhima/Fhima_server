import { useState } from 'react';
import { CheckCircle2, Eye, HelpCircle, MinusCircle } from 'lucide-react';
import { api } from '../../api/client';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { useApiData } from '../../hooks/useApiData';
import { formatDateTimeFr } from '../../lib/format';

export function TasksView() {
  const tasks = useApiData(() => api.getTasks(), []);
  const [filterType, setFilterType] = useState<'all' | 'systemd' | 'cron'>('all');
  const list = tasks.data?.data ?? [];
  const warning = typeof tasks.data?.meta?.warning === 'string' ? tasks.data.meta.warning : null;
  const visible = list.filter((t) => filterType === 'all' || t.type === filterType);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Tâches planifiées
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Timers systemd et tâches cron système, dernier résultat et prochaine exécution. Consultation seule.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Eye className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          <span>GET /api/v1/tasks · lecture seule</span>
        </span>
      </div>

      {tasks.loading && !tasks.data ? (
        <LoadingState label="Chargement des tâches planifiées…" />
      ) : tasks.error ? (
        <ErrorState message={tasks.error} onRetry={tasks.reload} />
      ) : (
        <>
          {warning && (
            <div
              role="status"
              className="p-gutter-md rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container font-body text-body-sm"
            >
              {warning}
            </div>
          )}

          {list.length === 0 ? (
            <EmptyState message="Aucune tâche planifiée retournée par l’API." />
          ) : (
            <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-sm">Planifications actives</h2>
                <div className="inline-flex items-center p-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
                  {(
                    [
                      { id: 'all', label: `Toutes (${list.length})` },
                      { id: 'systemd', label: 'systemd' },
                      { id: 'cron', label: 'cron' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={filterType === tab.id}
                      onClick={() => setFilterType(tab.id)}
                      className={`px-gutter-sm py-gutter-xs rounded font-label text-label-sm transition-colors duration-state-change whitespace-nowrap ${
                        filterType === tab.id
                          ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {visible.length === 0 ? (
                <EmptyState message="Aucune tâche pour ce filtre." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                        <th className="py-gutter-xs pr-gutter-md">Tâche</th>
                        <th className="py-gutter-xs pr-gutter-md">Type</th>
                        <th className="py-gutter-xs pr-gutter-md">Planification</th>
                        <th className="py-gutter-xs pr-gutter-md">Dernier résultat</th>
                        <th className="py-gutter-xs">Prochaine exécution</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                      {visible.map((task) => (
                        <tr key={task.id}>
                          <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">{task.name}</td>
                          <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">{task.type}</td>
                          <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">
                            {task.schedule || '—'}
                          </td>
                          <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">
                            {task.last_result === 'success' ? (
                              <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{task.last_result_label}</span>
                              </span>
                            ) : task.last_result === 'unavailable' ? (
                              <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>
                                  {task.last_result_label} · Indisponible
                                  {task.last_run ? ` (${formatDateTimeFr(task.last_run)})` : ''}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                                <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{task.last_result_label}</span>
                              </span>
                            )}
                          </td>
                          <td className="py-gutter-sm tabular-nums whitespace-nowrap">
                            {task.next_run && task.next_run !== '—' ? formatDateTimeFr(task.next_run) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}
