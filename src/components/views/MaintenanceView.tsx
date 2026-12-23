import { useEffect, useState } from 'react';
import { HardDrive, RotateCw, ScrollText, ShieldCheck, Trash2, Wrench } from 'lucide-react';
import { api } from '../../api/client';
import { JobDto } from '../../api/types';
import { FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { errorMessage, useApiData } from '../../hooks/useApiData';
import { formatDateTimeFr } from '../../lib/format';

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
  const stacks = useApiData(() => api.getDockerStacks(), []);
  const [pending, setPending] = useState<PendingAction>(null);
  const [dockerScope, setDockerScope] = useState<'images' | 'cache' | 'all'>('all');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const jobList = jobs.data ?? [];
  const activeJob = jobList.find((j) => j.status === 'queued' || j.status === 'running') ?? null;
  const stackList = stacks.data?.data ?? [];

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
            : `Tâche lancée (${jobStatusLabel(job.status)}) : ${job.type} ${job.target}.`,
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
          : 'Conséquence : télécharge les nouvelles images et recrée les conteneurs de la stack. Un court arrêt de service est possible. L’action est inscrite au journal d’audit.';

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Maintenance
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Opérations de nettoyage et mises à jour de stacks. Chaque exécution demande confirmation et est auditée.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <ShieldCheck className="w-3.5 h-3.5 text-success" aria-hidden="true" />
          <span>Scripts root validés · sans argument libre</span>
        </span>
      </div>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-xs">
              <span className="font-title text-title-sm">Cache &amp; images Docker</span>
              <HardDrive className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
            </div>
            <span className="font-mono text-mono-lg tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Indisponible
            </span>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Taille récupérable non fournie par l’API. Choisissez une portée puis confirmez.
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
            <span className="font-mono text-mono-lg tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Indisponible
            </span>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Taille du cache non fournie par l’API. La purge vide le cache APT.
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
            <span className="font-mono text-mono-lg tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Indisponible
            </span>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Taille du journal non fournie par l’API. La rotation vise 250 Mo (variable SENTINEL_JOURNAL_MAX_SIZE).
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
          <EmptyState message="Aucune stack autorisée (variable ALLOWED_STACKS)." />
        ) : (
          <div className="flex flex-col divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {stackList.map((stack) => (
              <div key={stack.name} className="py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="font-mono text-mono-sm">
                  {stack.name} · {stack.containers.length} conteneur(s)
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
          <button
            type="button"
            onClick={jobs.reload}
            className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-sm"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Actualiser</span>
          </button>
        </div>
        {jobs.loading && !jobs.data ? (
          <LoadingState label="Chargement des tâches…" />
        ) : jobs.error ? (
          <ErrorState message={jobs.error} onRetry={jobs.reload} />
        ) : jobList.length === 0 ? (
          <EmptyState message="Aucune tâche de maintenance récente." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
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
                    <td className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                      {formatDateTimeFr(job.created_at)}
                    </td>
                    <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">{job.type}</td>
                    <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">{job.target}</td>
                    <td className={`py-gutter-sm pr-gutter-md whitespace-nowrap ${jobTone(job.status)}`}>
                      {jobStatusLabel(job.status)} · {job.progress} %
                    </td>
                    <td className="py-gutter-sm break-words">{job.message || '—'}</td>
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
