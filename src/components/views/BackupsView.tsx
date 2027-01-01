import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  MinusCircle,
  Play,
  XCircle,
} from 'lucide-react';
import { api } from '../../api/client';
import { ApiMeta, BackupRepoDto, JobDto } from '../../api/types';
import { FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';
import { PageHeader } from '../PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { errorMessage, useApiData } from '../../hooks/useApiData';
import { formatDateTimeFr } from '../../lib/format';

function statusTone(status: string): string {
  if (status === 'success') return 'text-success';
  if (status === 'running' || status === 'queued') return 'text-accent';
  return 'text-danger';
}

function repoLabel(repo: BackupRepoDto): string {
  if (repo.status === 'unreachable') return 'Dépôt inaccessible';
  if (repo.status === 'unconfigured') return repo.status_label || 'Non configuré';
  return repo.status_label;
}

export function BackupsView({ isAdmin = true }: { isAdmin?: boolean }) {
  const data = useApiData(
    () =>
      Promise.all([api.getBackupReposWithMeta(), api.getBackupRuns(50)]).then(([repos, runs]) => ({
        repos: repos.data,
        repoMeta: repos.meta as ApiMeta | undefined,
        runs,
      })),
    []
  );
  const [selectedRepo, setSelectedRepo] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeJob, setActiveJob] = useState<JobDto | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const repos = data.data?.repos ?? [];
  const repoMeta = data.data?.repoMeta;
  const runs = data.data?.runs ?? [];
  const lastRun = runs[0] ?? null;
  const lastSuccess = runs.find((r) => r.status === 'success') ?? null;

  useEffect(() => {
    if (!activeJob || (activeJob.status !== 'queued' && activeJob.status !== 'running')) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      api
        .getJob(activeJob.id)
        .then((job) => {
          setActiveJob(job);
          if (job.status === 'success' || job.status === 'failed') {
            const isRestore = job.type === 'backup_restore_test';
            const output = (job.result as { details?: { output?: string } } | undefined)?.details?.output;
            const detail = output ? ` Détail : ${String(output).slice(-500)}` : '';
            setFeedback({
              tone: job.status === 'success' ? 'success' : 'error',
              message:
                job.status === 'success'
                  ? isRestore
                    ? `Test de restauration réussi : ${job.message}`
                    : `Sauvegarde terminée : ${job.message}`
                  : isRestore
                    ? `Échec du test de restauration : ${job.message}${detail}`
                    : `Échec de la sauvegarde : ${job.message}${detail}`,
            });
            data.reload();
          }
        })
        .catch(() => {
          // Le prochain passage réessaie.
        });
    }, 2000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeJob?.id, activeJob?.status]);

  const openModal = () => {
    setSelectedRepo(repos.length === 1 ? repos[0].name : selectedRepo || repos[0]?.name || '');
    setModalOpen(true);
  };

  const openRestoreModal = () => {
    setSelectedRepo(repos.length === 1 ? repos[0].name : selectedRepo || repos[0]?.name || '');
    setRestoreModalOpen(true);
  };

  const launchRestore = async () => {
    if (!selectedRepo) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const job = await api.restoreTestBackup(selectedRepo);
      setActiveJob(job);
      setFeedback({ tone: 'info', message: `Test de restauration lancé sur ${selectedRepo} (tâche ${job.id.slice(0, 8)}).` });
      data.reload();
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const launch = async () => {
    if (!selectedRepo) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const job = await api.runBackup(selectedRepo);
      setActiveJob(job);
      setFeedback({ tone: 'info', message: `Sauvegarde lancée sur ${selectedRepo} (tâche ${job.id.slice(0, 8)}).` });
      data.reload();
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Sauvegardes"
        description={
          <>
            Dépôts Restic configurés, historique des exécutions et lancement confirmé.
          </>
        }
        onRefresh={data.reload}
        refreshing={data.loading}
      >
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              disabled={repos.length === 0 || submitting || (activeJob !== null && (activeJob.status === 'queued' || activeJob.status === 'running'))}
              onClick={openRestoreModal}
              className="inline-flex items-center gap-gutter-xs whitespace-nowrap px-gutter-sm sm:px-gutter-md py-gutter-xs sm:py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-md lg:text-label-lg hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-4 h-4 text-success" aria-hidden="true" />
              <span>Tester la restauration</span>
            </button>
            <button
              type="button"
              disabled={repos.length === 0 || submitting || (activeJob !== null && (activeJob.status === 'queued' || activeJob.status === 'running'))}
              onClick={openModal}
              className="inline-flex items-center gap-gutter-xs whitespace-nowrap px-gutter-sm sm:px-gutter-md py-gutter-xs sm:py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md lg:text-label-lg hover:opacity-90 transition-opacity duration-state-change disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span>Lancer une sauvegarde</span>
            </button>
          </div>
        )}
      </PageHeader>

      {repos.length > 0 && isAdmin && (
        <div className="flex flex-col gap-gutter-xs max-w-sm">
          <label
            htmlFor="backup-repo"
            className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
          >
            Dépôt cible du lancement
          </label>
          <select
            id="backup-repo"
            value={selectedRepo}
            onChange={(e) => setSelectedRepo(e.target.value)}
            className="w-full px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm"
          >
            {repos.map((repo) => (
              <option key={repo.id} value={repo.name}>
                {repo.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      {data.loading && !data.data ? (
        <LoadingState label="Chargement des sauvegardes…" />
      ) : data.error ? (
        <ErrorState message={data.error} onRetry={data.reload} />
      ) : (
        <>
          {activeJob && (
            <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="font-title text-title-sm">
                  Tâche {activeJob.type} · {activeJob.target}
                </span>
                <span className={`font-mono text-mono-sm ${statusTone(activeJob.status)}`}>
                  {activeJob.status} · {activeJob.progress} %
                </span>
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {activeJob.message}
              </span>
              <div className="w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
                <div className="h-full rounded-full bg-accent" style={{ width: `${activeJob.progress}%` }} />
              </div>
            </section>
          )}

          {repos.filter((r) => ['stale-test', 'unconfigured', 'unreachable', 'unverified'].includes(r.status)).length > 0 && (
            <section className="flex flex-col gap-gutter-sm">
              {repos
                .filter((r) => ['stale-test', 'unconfigured', 'unreachable', 'unverified'].includes(r.status))
                .map((repo) => (
                  <div
                    key={repo.id}
                    role="status"
                    className="flex items-start gap-gutter-sm p-gutter-md rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-warning" aria-hidden="true" />
                    <div className="flex flex-col min-w-0">
                      <span className="font-title text-title-sm">
                        {repo.name} · {repoLabel(repo)}
                      </span>
                      <span className="font-body text-body-sm break-words">{repo.detail}</span>
                    </div>
                  </div>
                ))}
            </section>
          )}

          <section className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm lg:gap-gutter-md">
            <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Dernière exécution
              </span>
              <span className="font-mono text-mono-md tabular-nums">
                {lastRun ? formatDateTimeFr(lastRun.date) : 'Aucune exécution'}
              </span>
              <span className={`font-mono text-mono-sm ${lastRun ? statusTone(lastRun.status) : ''}`}>
                {lastRun ? `${lastRun.target} · ${lastRun.status_label}` : '—'}
              </span>
            </article>
            <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Dernière réussite
              </span>
              <span className="font-mono text-mono-md tabular-nums">
                {lastSuccess ? formatDateTimeFr(lastSuccess.date) : 'Aucune'}
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {lastSuccess
                  ? `${lastSuccess.target} · ${lastSuccess.size_label} · ${lastSuccess.duration}`
                  : '—'}
              </span>
            </article>
          </section>

          <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
              <h2 className="font-title text-title-sm">Dépôts configurés</h2>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {repos.length} dépôt{repos.length > 1 ? 's' : ''}
              </span>
            </div>
            {repos.length === 0 ? (
              <div role="status" className="flex items-start gap-gutter-sm p-gutter-md rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-warning" aria-hidden="true" />
                <div className="flex flex-col min-w-0">
                  <span className="font-title text-title-sm">
                    {repoMeta?.label ?? 'Non configuré'}
                  </span>
                  <span className="font-body text-body-sm break-words">
                    {repoMeta?.reason ?? 'Aucun dépôt de sauvegarde configuré (variable BACKUP_REPOS).'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
                {repos.map((repo) => (
                  <div
                    key={repo.id}
                    className={`p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border flex flex-col gap-gutter-xs ${
                      ['stale-test', 'unreachable', 'unverified'].includes(repo.status)
                        ? 'border-warning/40'
                        : repo.status === 'unconfigured'
                          ? 'border-dashed border-light-outline dark:border-dark-outline'
                          : 'border-light-outline-variant dark:border-dark-outline-variant'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-gutter-xs">
                      <span className="font-mono text-mono-md">{repo.name}</span>
                      {repo.status === 'active' ? (
                        <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{repo.status_label}</span>
                        </span>
                      ) : ['stale-test', 'unreachable', 'unverified'].includes(repo.status) ? (
                        <span className="inline-flex items-center gap-gutter-xs text-warning font-label text-label-sm shrink-0">
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{repoLabel(repo)}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm shrink-0">
                          <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{repoLabel(repo)}</span>
                        </span>
                      )}
                    </div>
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                      {repo.detail}
                    </span>
                    {repo.last_run && (
                      <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Dernière : {formatDateTimeFr(repo.last_run)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-sm">Historique des exécutions</h2>
            {runs.length === 0 ? (
              <EmptyState message="Aucune sauvegarde enregistrée." />
            ) : (
              <div className="overflow-x-auto">
                <table className="rtable w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                      <th className="py-gutter-xs pr-gutter-md">Date</th>
                      <th className="py-gutter-xs pr-gutter-md">Cible</th>
                      <th className="py-gutter-xs pr-gutter-md">Taille</th>
                      <th className="py-gutter-xs pr-gutter-md">Durée</th>
                      <th className="py-gutter-xs">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {runs.map((run) => (
                      <tr key={run.id}>
                        <td data-label="Date" className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                          {formatDateTimeFr(run.date)}
                        </td>
                        <td data-label="Cible" className="py-gutter-sm pr-gutter-md whitespace-nowrap">{run.target}</td>
                        <td data-label="Taille" className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                          {run.size_label || '—'}
                        </td>
                        <td data-label="Durée" className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                          {run.duration || '—'}
                        </td>
                        <td data-label="Statut" className="py-gutter-sm whitespace-nowrap">
                          {run.status === 'success' ? (
                            <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{run.status_label}</span>
                            </span>
                          ) : run.status === 'running' ? (
                            <span className="inline-flex items-center gap-gutter-xs text-accent font-label text-label-sm">
                              <span>{run.status_label}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-gutter-xs text-danger font-label text-label-sm">
                              <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{run.status_label}</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <ConfirmModal
        open={modalOpen}
        icon={<Archive className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />}
        title="Lancer une sauvegarde ?"
        target={selectedRepo || '—'}
        consequence="Conséquence : une sauvegarde Restic de /home/fhima est lancée immédiatement. Une lecture disque soutenue est possible pendant l'exécution. L'action sera inscrite au journal d'audit."
        confirmLabel={submitting ? 'Lancement…' : 'Confirmer le lancement'}
        onConfirm={() => {
          setModalOpen(false);
          void launch();
        }}
        onClose={() => setModalOpen(false)}
      />

      <ConfirmModal
        open={restoreModalOpen}
        icon={<CheckCircle2 className="w-5 h-5 text-success shrink-0" aria-hidden="true" />}
        title="Tester la restauration ?"
        target={selectedRepo || '—'}
        consequence="Conséquence : un fichier témoin est restauré dans un dossier temporaire puis vérifié. Le dossier temporaire est supprimé à la fin. L'action sera inscrite au journal d'audit."
        confirmLabel={submitting ? 'Lancement…' : 'Confirmer le test'}
        onConfirm={() => {
          setRestoreModalOpen(false);
          void launchRestore();
        }}
        onClose={() => setRestoreModalOpen(false)}
      />
    </>
  );
}
