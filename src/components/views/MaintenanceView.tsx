import { useState } from 'react';
import { HardDrive, ScrollText, ShieldCheck, Trash2, Wrench } from 'lucide-react';
import { FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';

interface MaintenanceViewProps {
  dockerReclaimableGb: number;
  aptCacheMb: number;
  journalSizeMb: number;
  feedback: FeedbackState | null;
  onClearFeedback: () => void;
  onCleanDocker: () => void;
  onCleanApt: () => void;
  onCleanJournal: () => void;
}

type MaintenanceTask = 'docker' | 'apt' | 'journal' | null;

export function MaintenanceView({
  dockerReclaimableGb,
  aptCacheMb,
  journalSizeMb,
  feedback,
  onClearFeedback,
  onCleanDocker,
  onCleanApt,
  onCleanJournal,
}: MaintenanceViewProps) {
  const [confirmTask, setConfirmTask] = useState<MaintenanceTask>(null);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Maintenance
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Opérations de nettoyage ciblées et sécurisées. Chaque exécution requiert confirmation et est auditée.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <ShieldCheck className="w-3.5 h-3.5 text-success" aria-hidden="true" />
          <span>Volumes persistants protégés</span>
        </span>
      </div>

      <FeedbackBanner feedback={feedback} onClose={onClearFeedback} />

      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        {/* Docker prune */}
        <article
          className={`p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border flex flex-col justify-between gap-gutter-md ${
            dockerReclaimableGb > 0
              ? 'border-warning/50'
              : 'border-light-outline dark:border-dark-outline'
          }`}
        >
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-xs">
              <span className="font-title text-title-sm">Cache &amp; images Docker</span>
              <HardDrive className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
            </div>
            <span className="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {dockerReclaimableGb.toFixed(1).replace('.', ',')} Go
            </span>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Images orphelines, conteneurs arrêtés et cache BuildKit sur /var/lib/docker.
            </p>
          </div>
          <button
            type="button"
            disabled={dockerReclaimableGb === 0}
            onClick={() => setConfirmTask('docker')}
            className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>{dockerReclaimableGb === 0 ? 'Déjà nettoyé' : 'Nettoyer Docker'}</span>
          </button>
        </article>

        {/* APT cache */}
        <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-xs">
              <span className="font-title text-title-sm">Cache des paquets APT</span>
              <Wrench className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
            </div>
            <span className="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {aptCacheMb} Mo
            </span>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Archives .deb obsolètes stockées dans /var/cache/apt/archives.
            </p>
          </div>
          <button
            type="button"
            disabled={aptCacheMb === 0}
            onClick={() => setConfirmTask('apt')}
            className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>{aptCacheMb === 0 ? 'Déjà nettoyé' : 'Purger le cache APT'}</span>
          </button>
        </article>

        {/* Journald */}
        <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-xs">
              <span className="font-title text-title-sm">Journaux systemd</span>
              <ScrollText className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
            </div>
            <span className="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {journalSizeMb >= 1000
                ? `${(journalSizeMb / 1024).toFixed(2).replace('.', ',')} Go`
                : `${journalSizeMb} Mo`}
            </span>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Rotation des journaux anciens au-delà de 30 jours (conservation des récents).
            </p>
          </div>
          <button
            type="button"
            disabled={journalSizeMb <= 250}
            onClick={() => setConfirmTask('journal')}
            className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>{journalSizeMb <= 250 ? 'Optimisé (≤ 250 Mo)' : 'Réduire les journaux'}</span>
          </button>
        </article>
      </section>

      <ConfirmModal
        open={confirmTask !== null}
        icon={<Trash2 className="w-5 h-5 text-warning shrink-0" aria-hidden="true" />}
        title={
          confirmTask === 'docker'
            ? 'Nettoyer le cache Docker ?'
            : confirmTask === 'apt'
              ? 'Purger le cache APT ?'
              : 'Réduire les journaux systemd ?'
        }
        target={
          confirmTask === 'docker'
            ? 'docker system prune -af --volumes=false'
            : confirmTask === 'apt'
              ? 'apt-get clean && apt-get autoclean'
              : 'journalctl --vacuum-size=250M'
        }
        consequence={
          confirmTask === 'docker'
            ? `Conséquence : libère environ ${dockerReclaimableGb.toFixed(1).replace('.', ',')} Go sur /var/lib/docker. Aucun volume persistant ni conteneur en cours d'exécution n'est affecté.`
            : confirmTask === 'apt'
              ? `Conséquence : libère ${aptCacheMb} Mo d'archives .deb locales sur la partition /.`
              : 'Conséquence : conserve uniquement les 250 Mo les plus récents de journaux systemd.'
        }
        confirmLabel="Confirmer l'opération"
        onConfirm={() => {
          if (confirmTask === 'docker') onCleanDocker();
          else if (confirmTask === 'apt') onCleanApt();
          else if (confirmTask === 'journal') onCleanJournal();
          setConfirmTask(null);
        }}
        onClose={() => setConfirmTask(null)}
      />
    </>
  );
}
