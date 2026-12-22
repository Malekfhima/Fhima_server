import { useState } from 'react';
import { CheckCircle2, Eye, HelpCircle, MinusCircle } from 'lucide-react';
import { ScheduledTask } from '../../types/sentinel';

interface TasksViewProps {
  tasks: ScheduledTask[];
}

export function TasksView({ tasks }: TasksViewProps) {
  const [filterType, setFilterType] = useState<'all' | 'systemd' | 'cron'>('all');
  const visible = tasks.filter((t) => filterType === 'all' || t.type === filterType);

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
          <span>systemd-timers + cron · lecture seule</span>
        </span>
      </div>

      <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <h2 className="font-title text-title-sm">Planifications actives</h2>
          <div className="inline-flex items-center p-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
            {(
              [
                { id: 'all', label: `Toutes (${tasks.length})` },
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

        {/* Liste mobile (390 px) */}
        <div className="md:hidden flex flex-col gap-gutter-sm">
          {visible.map((task) => {
            const isUnconfigured = task.lastResult === 'unconfigured';
            if (isUnconfigured) {
              return (
                <div
                  key={task.id}
                  className="p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-dashed border-light-outline dark:border-dark-outline flex items-center justify-between gap-gutter-sm"
                >
                  <div className="flex flex-col min-w-0">
                    <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {task.name}
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {task.lastResultLabel}
                    </span>
                  </div>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                    Non config.
                  </span>
                </div>
              );
            }
            return (
              <div
                key={task.id}
                className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs"
              >
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface truncate">
                    {task.name}
                  </span>
                  {task.lastResult === 'success' ? (
                    <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{task.lastResultLabel}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm shrink-0">
                      <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{task.lastResultLabel}</span>
                    </span>
                  )}
                </div>
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Prochaine : {task.nextRun} · {task.type}
                </span>
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                <th className="py-gutter-xs pr-gutter-md">Tâche</th>
                <th className="py-gutter-xs pr-gutter-md">Type</th>
                <th className="py-gutter-xs pr-gutter-md">Dernier résultat</th>
                <th className="py-gutter-xs">Prochaine exécution</th>
              </tr>
            </thead>
            <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {visible.map((task) => {
                const isUnconfigured = task.lastResult === 'unconfigured';
                return (
                  <tr key={task.id}>
                    <td
                      className={`py-gutter-sm pr-gutter-md whitespace-nowrap ${
                        isUnconfigured
                          ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          : ''
                      }`}
                    >
                      {task.name}
                    </td>
                    <td
                      className={`py-gutter-sm pr-gutter-md whitespace-nowrap ${
                        isUnconfigured
                          ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          : ''
                      }`}
                    >
                      {task.type}
                    </td>
                    <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">
                      {task.lastResult === 'success' ? (
                        <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{task.lastResultLabel}</span>
                        </span>
                      ) : task.lastResult === 'unavailable' ? (
                        <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                          <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{task.lastResultLabel}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                          <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{task.lastResultLabel}</span>
                        </span>
                      )}
                    </td>
                    <td
                      className={`py-gutter-sm tabular-nums whitespace-nowrap ${
                        isUnconfigured
                          ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          : ''
                      }`}
                    >
                      {task.nextRun}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
