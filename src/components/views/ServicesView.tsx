import { useState } from 'react';
import { CheckCircle2, Cpu, RotateCw, Terminal } from 'lucide-react';
import { FeedbackState, SystemService } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';

interface ServicesViewProps {
  services: SystemService[];
  feedback: FeedbackState | null;
  onClearFeedback: () => void;
  onRestartService: (serviceId: string) => void;
  onViewLogs: (unitName: string) => void;
}

export function ServicesView({
  services,
  feedback,
  onClearFeedback,
  onRestartService,
  onViewLogs,
}: ServicesViewProps) {
  const [pendingService, setPendingService] = useState<SystemService | null>(null);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Services système
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Unités systemd critiques de l&apos;hôte Ubuntu. Accès direct aux journaux prédéfinis.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Cpu className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          <span>systemd · {services.length} unités suivies</span>
        </span>
      </div>

      <FeedbackBanner feedback={feedback} onClose={onClearFeedback} />

      <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        {services.map((svc) => (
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
              <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Actif</span>
              </span>
            </header>

            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {svc.description}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
              <div className="flex items-center gap-gutter-md font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <span>Uptime : {svc.uptime}</span>
                <span>RAM : {svc.memory}</span>
              </div>

              <div className="flex items-center gap-gutter-xs">
                <button
                  type="button"
                  onClick={() => onViewLogs(svc.unit.replace('.service', ''))}
                  className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high whitespace-nowrap"
                >
                  <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Journaux</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPendingService(svc)}
                  className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high whitespace-nowrap"
                >
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Redémarrer</span>
                </button>
              </div>
            </div>
          </article>
        ))}
      </section>

      <ConfirmModal
        open={pendingService !== null}
        icon={<RotateCw className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />}
        title="Redémarrer le service systemd ?"
        target={pendingService?.unit ?? ''}
        consequence="Conséquence : l'unité sera redémarrée immédiatement. Les connexions actives gérées par ce service peuvent être brièvement interrompues."
        confirmLabel="Confirmer le redémarrage"
        onConfirm={() => {
          if (pendingService) {
            onRestartService(pendingService.id);
            setPendingService(null);
          }
        }}
        onClose={() => setPendingService(null)}
      />
    </>
  );
}
