import { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Database,
  MinusCircle,
  Play,
  Timer,
  XCircle,
} from 'lucide-react';
import { BackupRepo, BackupRun, FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';

interface BackupsViewProps {
  repos: BackupRepo[];
  runs: BackupRun[];
  feedback: FeedbackState | null;
  onClearFeedback: () => void;
  onRunBackup: () => void;
}

export function BackupsView({
  repos,
  runs,
  feedback,
  onClearFeedback,
  onRunBackup,
}: BackupsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Sauvegardes
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Instantanés chiffrés Restic vers NAS local et stockage hors site. Consultation et lancement confirmé uniquement.
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-gutter-xs whitespace-nowrap px-gutter-sm sm:px-gutter-md py-gutter-xs sm:py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md lg:text-label-lg hover:opacity-90 transition-opacity duration-state-change"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            <span className="sm:hidden">Lancer</span>
            <span className="hidden sm:inline">Lancer une sauvegarde</span>
          </button>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onClose={onClearFeedback} />

      {/* Alerte test ancien */}
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-gutter-md p-gutter-md rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container"
      >
        <div className="flex items-center gap-gutter-sm min-w-0">
          <AlertTriangle className="w-5 h-5 text-warning shrink-0" aria-hidden="true" />
          <div className="flex flex-col">
            <span className="font-title text-title-sm">
              Test de restauration hors site ancien (38 jours)
            </span>
            <span className="font-body text-body-sm opacity-90">
              La politique recommande une vérification mensuelle (&lt; 30 jours) sur{' '}
              <span className="font-mono">b2-offsite-eu</span>.
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-warning/40 font-label text-label-sm shrink-0">
          <Clock className="w-3.5 h-3.5 text-warning" aria-hidden="true" />
          <span>À vérifier</span>
        </span>
      </div>

      {/* Synthèse */}
      <section aria-label="Résumé des sauvegardes" className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-md">
        <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Dernière réussite
            </span>
            <span className="inline-flex items-center gap-gutter-xs text-success">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-label text-label-sm">Réussie</span>
            </span>
          </div>
          <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
            {runs[0]?.date.slice(0, 5) ?? '22/12'} · {runs[0]?.date.slice(11, 16) ?? '03:14'}
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Restic · chiffré AES-256
          </span>
        </article>

        <article className="hidden sm:flex p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Volume sauvegardé
            </span>
            <Database className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          </div>
          <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
            48,2 Go
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Delta : +412 Mo
          </span>
        </article>

        <article className="hidden sm:flex p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Durée d&apos;exécution
            </span>
            <Timer className="w-3.5 h-3.5 text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true" />
          </div>
          <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
            6 min 42 s
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Moy. 7 j : 6 min 58 s
          </span>
        </article>

        <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-warning/50 flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Dernier test restauration
            </span>
            <span className="inline-flex items-center gap-gutter-xs text-warning">
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-label text-label-sm">Ancien</span>
            </span>
          </div>
          <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
            16/12/2026
          </span>
          <span className="font-mono text-mono-sm text-warning">
            NAS : 6 j · Hors site : 38 j
          </span>
        </article>
      </section>

      {/* Dépôts de destination */}
      <section
        aria-label="Dépôts de sauvegarde"
        className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md"
      >
        <header className="flex items-center justify-between">
          <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
            Dépôts de destination
          </h2>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {repos.length} cibles déclarées
          </span>
        </header>
        {/* Liste mobile (390 px) */}
        <div className="md:hidden flex flex-col gap-gutter-sm">
          {repos.map((repo) => {
            const isUnconfigured = repo.status === 'unconfigured';
            return (
              <div
                key={repo.id}
                className={`flex items-center justify-between gap-gutter-sm pb-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant last:border-0 last:pb-0 ${
                  isUnconfigured ? 'opacity-90' : ''
                }`}
              >
                <div className="flex flex-col min-w-0">
                  <span
                    className={`font-mono text-mono-sm truncate ${
                      isUnconfigured
                        ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        : 'text-light-on-surface dark:text-dark-on-surface'
                    }`}
                  >
                    {repo.name}
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {repo.detail}
                  </span>
                </div>
                {repo.status === 'active' ? (
                  <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{repo.statusLabel}</span>
                  </span>
                ) : repo.status === 'stale-test' ? (
                  <span className="inline-flex items-center gap-gutter-xs text-warning font-label text-label-sm shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{repo.statusLabel}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm shrink-0">
                    <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{repo.statusLabel}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="hidden md:grid grid-cols-3 gap-gutter-md">
          {repos.map((repo) => (
            <div
              key={repo.id}
              className={`p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border flex flex-col gap-gutter-xs ${
                repo.status === 'stale-test'
                  ? 'border-warning/40'
                  : repo.status === 'unconfigured'
                    ? 'border-dashed border-light-outline dark:border-dark-outline'
                    : 'border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              <div className="flex items-center justify-between gap-gutter-xs">
                <span
                  className={`font-mono text-mono-md ${
                    repo.status === 'unconfigured'
                      ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      : 'text-light-on-surface dark:text-dark-on-surface'
                  }`}
                >
                  {repo.name}
                </span>
                {repo.status === 'active' ? (
                  <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{repo.statusLabel}</span>
                  </span>
                ) : repo.status === 'stale-test' ? (
                  <span className="inline-flex items-center gap-gutter-xs text-warning font-label text-label-sm shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{repo.statusLabel}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm shrink-0">
                    <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{repo.statusLabel}</span>
                  </span>
                )}
              </div>
              {repo.path && (
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {repo.path}
                </span>
              )}
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {repo.detail}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Historique */}
      <section
        aria-label="Historique des sauvegardes"
        className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md"
      >
        <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
          Historique des exécutions
        </h2>
        {/* Liste mobile (390 px) */}
        <div className="md:hidden flex flex-col gap-gutter-sm">
          {runs.map((run) => (
            <div
              key={run.id}
              className="flex items-center justify-between gap-gutter-sm pb-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant last:border-0 last:pb-0"
            >
              <div className="flex flex-col min-w-0">
                <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface truncate">
                  {run.target}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {run.date} · {run.size} · {run.duration}
                </span>
              </div>
              {run.status === 'success' ? (
                <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{run.statusLabel}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-gutter-xs text-danger font-label text-label-sm shrink-0">
                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{run.statusLabel}</span>
                </span>
              )}
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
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
                  <td className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                    {run.date}
                  </td>
                  <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">{run.target}</td>
                  <td className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                    {run.size}
                  </td>
                  <td className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                    {run.duration}
                  </td>
                  <td className="py-gutter-sm whitespace-nowrap">
                    {run.status === 'success' ? (
                      <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{run.statusLabel}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-gutter-xs text-danger font-label text-label-sm">
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{run.statusLabel}</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmModal
        open={modalOpen}
        icon={<Archive className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />}
        title="Lancer une sauvegarde ?"
        target="restic-nas-local (/srv/docker, /etc, /srv/uploads)"
        consequence="Conséquence : lecture disque soutenue pendant ~6 minutes. Aucun service ne sera interrompu et l'action sera inscrite au journal d'audit."
        confirmLabel="Confirmer le lancement"
        onConfirm={() => {
          setModalOpen(false);
          onRunBackup();
        }}
        onClose={() => setModalOpen(false)}
      />
    </>
  );
}
