import { useEffect, useState } from 'react';
import { HardDrive, RotateCw, ScrollText, Trash2, Wrench } from 'lucide-react';
import { api } from '../../api/client';
import { JobDto } from '../../api/types';
import { FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';
import { PageHeader } from '../PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { errorMessage, useApiData } from '../../hooks/useApiData';
import { formatDateTimeFr } from '../../lib/format';
import { actionLabel } from '../../lib/labels';

type PendingAction =
  | { type: 'docker'; scope: 'images' | 'cache' | 'all' }
  | { type: 'apt' }
  | { type: 'journal' }
  | { type: 'stack'; stack: string }
  | null;

function jobTone(status: string): string {
  if (status === 'success') return 'text-success';
  if (status === 'failed') return 'text-danger';
  return 'text-accent';
}

function jobStatusLabel(status: string): string {
  if (status === 'queued') return 'En attente';
  if (status === 'running') return 'En cours';
  if (status === 'success') return 'Terminée';
  if (status === 'failed') return 'Échouée';
  return status;
}

export function MaintenanceView({ isAdmin = true }: { isAdmin?: boolean }) {
  const jobs = useApiData(() => api.getJobs(20), []);
  const stacks = useApiData(() => api.getDockerStacks(false), []);
  const [pending, setPending] = useState<PendingAction>(null);
  const [dockerScope, setDockerScope] = useState<'images' | 'cache' | 'all'>('all');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const jobList = jobs.data ?? [];
  const activeJob = jobList.find((j) => j.status === 'queued' || j.status === 'running') ?? null;
  const stackList = (stacks.data?.data ?? []).filter((stack) => stack.updatable);

  useEffect(() => {
    if (!activeJob) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      jobs.reload();
    }, 3000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeJob?.id]);

  const launch = async (action: PendingAction) => {
    if (!action) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      let job: JobDto;
      if (action.type === 'docker') job = await api.dockerPrune(action.scope);
      else if (action.type === 'apt') job = await api.aptPurge();
      else if (action.type === 'journal') job = await api.journalVacuum();
      else job = await api.updateStack(action.stack);
      setFeedback({
        tone: job.status === 'failed' ? 'error' : 'info',
        message:
          job.status === 'failed'
            ? `Échec : ${job.message}`
            : `Tâche lancée (${jobStatusLabel(job.status)}) : ${actionLabel(job.type)} · ${job.target}.`,
      });
      jobs.reload();
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const busy = submitting || activeJob !== null;

  const confirmTitle =
    pending?.type === 'docker'
      ? 'Nettoyer Docker ?'
      : pending?.type === 'apt'
        ? 'Purger le cache APT ?'
        : pending?.type === 'journal'
          ? 'Réduire les journaux systemd ?'
          : pending?.type === 'stack'
            ? 'Mettre à jour la stack ?'
            : '';

  const confirmTarget =
    pending?.type === 'docker'
      ? `docker-maintenance.sh prune-${pending.scope === 'images' ? 'images' : pending.scope === 'cache' ? 'cache' : 'all'}`
      : pending?.type === 'apt'
        ? 'apt-purge.sh'
        : pending?.type === 'journal'
          ? 'journal-vacuum.sh'
          : pending?.type === 'stack'
            ? `docker-maintenance.sh stack-update ${pending.stack}`
            : '';

  const confirmConsequence =
    pending?.type === 'docker'
      ? 'Conséquence : supprime les images, conteneurs arrêtés ou cache de construction selon la portée choisie. Aucun volume persistant n’est supprimé. L’action est inscrite au journal d’audit.'
      : pending?.type === 'apt'
        ? 'Conséquence : vide le cache des paquets APT. L’action est inscrite au journal d’audit.'
        : pending?.type === 'journal'
          ? 'Conséquence : réduit la taille du journal systemd. L’action est inscrite au journal d’audit.'
          : 'Conséquence : télécharge les nouvelles images publiées et recrée les conteneurs concernés. Les images construites sur le serveur ne sont pas reconstruites. Un court arrêt de service est possible. L’action est inscrite au journal d’audit.';

  return (
    <>
      <PageHeader
        title="Maintenance"
        description={
          <>
            Opérations de nettoyage et mises à jour de stacks. Chaque exécution demande confirmation et est auditée.
          </>
        }
        onRefresh={jobs.reload}
        refreshing={jobs.loading}
      />

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-xs">
              <span className="font-title text-title-sm">Cache &amp; images Docker</span>
              <HardDrive className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Supprime les images inutilisées et le cache de construction.
            </p>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="docker-scope" className="font-label text-label-sm">
                Portée du nettoyage
              </label>
              <select
                id="docker-scope"
                value={dockerScope}
                onChange={(e) => setDockerScope(e.target.value as 'images' | 'cache' | 'all')}
                className="w-full px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm"
              >
                <option value="images">Images inutilisées</option>
                <option value="cache">Cache de construction</option>
                <option value="all">Images et cache</option>
              </select>
            </div>
          </div>
          <button
            type="button"
            disabled={busy || !isAdmin}
            title={!isAdmin ? 'Réservé à un administrateur' : undefined}
            onClick={() => setPending({ type: 'docker', scope: dockerScope })}
            className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>Nettoyer Docker</span>
          </button>
        </article>

        <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-xs">
              <span className="font-title text-title-sm">Cache des paquets APT</span>
              <Wrench className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Vide le cache des paquets téléchargés.
            </p>
          </div>
          <button
            type="button"
            disabled={busy || !isAdmin}
            title={!isAdmin ? 'Réservé à un administrateur' : undefined}
            onClick={() => setPending({ type: 'apt' })}
            className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>Purger le cache APT</span>
          </button>
        </article>

        <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-xs">
              <span className="font-title text-title-sm">Journaux systemd</span>
              <ScrollText className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Supprime les plus anciennes entrées. Le journal est réduit à 250 Mo par défaut.
            </p>
          </div>
          <button
            type="button"
            disabled={busy || !isAdmin}
            title={!isAdmin ? 'Réservé à un administrateur' : undefined}
            onClick={() => setPending({ type: 'journal' })}
            className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>Réduire les journaux</span>
          </button>
        </article>
      </section>

      <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
        <h2 className="font-title text-title-sm">Mises à jour de stacks Compose</h2>
        {stacks.loading && !stacks.data ? (
          <LoadingState label="Chargement des stacks…" />
        ) : stacks.error ? (
          <ErrorState message={stacks.error} onRetry={stacks.reload} />
        ) : stackList.length === 0 ? (
          <EmptyState message="Aucune stack Compose à mettre à jour (variable ALLOWED_STACKS)." />
        ) : (
          <div className="flex flex-col divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {stackList.map((stack) => (
              <div key={stack.name} className="py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="font-mono text-mono-sm">
                  {stack.name} · {stack.containers.length} conteneur{stack.containers.length > 1 ? 's' : ''}
                </span>
                <button
                  type="button"
                  disabled={busy || !stack.allowed || !isAdmin}
                  title={
                    !isAdmin
                      ? 'Réservé à un administrateur'
                      : !stack.allowed
                        ? 'Stack non autorisée'
                        : `Mettre à jour ${stack.name}`
                  }
                  onClick={() => setPending({ type: 'stack', stack: stack.name })}
                  className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mettre à jour</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
          <h2 className="font-title text-title-sm">Tâches de maintenance récentes</h2>
        </div>
        {jobs.loading && !jobs.data ? (
          <LoadingState label="Chargement des tâches…" />
        ) : jobs.error ? (
          <ErrorState message={jobs.error} onRetry={jobs.reload} />
        ) : jobList.length === 0 ? (
          <EmptyState message="Aucune tâche de maintenance récente." />
        ) : (
          <div className="overflow-x-auto">
            <table className="rtable w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                  <th className="py-gutter-xs pr-gutter-md">Créée</th>
                  <th className="py-gutter-xs pr-gutter-md">Type</th>
                  <th className="py-gutter-xs pr-gutter-md">Cible</th>
                  <th className="py-gutter-xs pr-gutter-md">Statut</th>
                  <th className="py-gutter-xs">Message</th>
                </tr>
              </thead>
              <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {jobList.map((job) => (
                  <tr key={job.id}>
                    <td data-label="Créée" className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                      {formatDateTimeFr(job.created_at)}
                    </td>
                    <td data-label="Type" className="py-gutter-sm pr-gutter-md whitespace-nowrap">{actionLabel(job.type)}</td>
                    <td data-label="Cible" className="py-gutter-sm pr-gutter-md whitespace-nowrap">{job.target}</td>
                    <td data-label="Statut" className={`py-gutter-sm pr-gutter-md whitespace-nowrap ${jobTone(job.status)}`}>
                      {jobStatusLabel(job.status)}
                      {job.status === 'running' ? ` · ${job.progress} %` : ''}
                    </td>
                    <td data-label="Message" className="py-gutter-sm break-words">{job.message || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmModal
        open={pending !== null}
        icon={<Trash2 className="w-5 h-5 text-warning shrink-0" aria-hidden="true" />}
        title={confirmTitle}
        target={confirmTarget}
        consequence={confirmConsequence}
        confirmLabel={submitting ? 'Lancement…' : "Confirmer l'opération"}
        onConfirm={() => {
          const action = pending;
          setPending(null);
          void launch(action);
        }}
        onClose={() => setPending(null)}
      />
    </>
  );
}
