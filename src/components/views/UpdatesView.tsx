import {
  AlertTriangle,
  Eye,
  HelpCircle,
  MinusCircle,
  Package,
  RotateCw,
  ShieldAlert,
} from 'lucide-react';
import { AptPackage } from '../../types/sentinel';

interface UpdatesViewProps {
  packages: AptPackage[];
  rebootRequired: boolean;
}

export function UpdatesView({ packages, rebootRequired }: UpdatesViewProps) {
  const securityCount = packages.filter((p) => p.classification === 'security').length;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Mises à jour
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Paquets APT en attente, correctifs de sécurité et statut de redémarrage. Consultation seule.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Eye className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          <span>Consultation seule · unattended-upgrades actif</span>
        </span>
      </div>

      {rebootRequired && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-gutter-md p-gutter-md rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container"
        >
          <div className="flex items-center gap-gutter-sm min-w-0">
            <RotateCw className="w-5 h-5 text-warning shrink-0" aria-hidden="true" />
            <div className="flex flex-col">
              <span className="font-title text-title-sm">Redémarrage système requis</span>
              <span className="font-body text-body-sm opacity-90">
                Le noyau <span className="font-mono">6.8.0-50-generic</span> a été installé lors du
                dernier cycle et attend un redémarrage planifié.
              </span>
            </div>
          </div>
          <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-warning/40 font-label text-label-sm shrink-0">
            <AlertTriangle className="w-3.5 h-3.5 text-warning" aria-hidden="true" />
            <span>Redémarrage requis</span>
          </span>
        </div>
      )}

      <section className="grid grid-cols-2 lg:grid-cols-3 gap-gutter-sm lg:gap-gutter-md">
        <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Paquets en attente
          </span>
          <span className="font-mono text-mono-lg tabular-nums">{packages.length}</span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Dernière vérif. : il y a 2 h
          </span>
        </article>
        <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-warning/50 flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Correctifs de sécurité
          </span>
          <span className="font-mono text-mono-lg tabular-nums text-warning">
            {securityCount}
          </span>
          <span className="inline-flex items-center gap-gutter-xs text-warning font-label text-label-sm">
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Priorité haute</span>
          </span>
        </article>
        <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Redémarrage noyau
          </span>
          <span className="font-mono text-mono-lg text-warning">
            {rebootRequired ? 'Requis' : 'Aucun'}
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            /var/run/reboot-required
          </span>
        </article>
      </section>

      <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <h2 className="font-title text-title-sm">Paquets en attente de mise à jour</h2>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Source : apt-cache
          </span>
        </div>
        {/* Liste mobile (390 px) */}
        <div className="md:hidden flex flex-col gap-gutter-sm">
          {packages.map((pkg) => {
            const isSec = pkg.classification === 'security';
            return (
              <div
                key={pkg.id}
                className="pb-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant last:border-0 last:pb-0 flex items-center justify-between gap-gutter-xs"
              >
                <div className="flex flex-col min-w-0">
                  <span className="font-mono text-mono-sm font-medium text-light-on-surface dark:text-dark-on-surface truncate">
                    {pkg.name}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    → {pkg.targetVersion}
                  </span>
                </div>
                {isSec ? (
                  <span className="inline-flex items-center gap-gutter-xs text-warning font-label text-label-sm shrink-0">
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{pkg.label}</span>
                  </span>
                ) : (
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                    {pkg.label}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                <th className="py-gutter-xs pr-gutter-md">Paquet</th>
                <th className="py-gutter-xs pr-gutter-md">Version installée</th>
                <th className="py-gutter-xs pr-gutter-md">Version cible</th>
                <th className="py-gutter-xs">Classification</th>
              </tr>
            </thead>
            <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {packages.map((pkg) => {
                const isSec = pkg.classification === 'security';
                return (
                  <tr
                    key={pkg.id}
                    className={
                      isSec ? 'bg-light-warning-container/20 dark:bg-dark-warning-container/20' : ''
                    }
                  >
                    <td className="py-gutter-sm pr-gutter-md font-medium whitespace-nowrap">
                      {pkg.name}
                    </td>
                    <td className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                      {pkg.installedVersion}
                    </td>
                    <td className="py-gutter-sm pr-gutter-md tabular-nums text-accent whitespace-nowrap">
                      {pkg.targetVersion}
                    </td>
                    <td className="py-gutter-sm whitespace-nowrap">
                      {isSec ? (
                        <span className="inline-flex items-center gap-gutter-xs text-warning font-label text-label-sm">
                          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{pkg.label}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                          <Package className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{pkg.label}</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        <div className="p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-dashed border-light-outline dark:border-dark-outline flex items-center gap-gutter-sm">
          <MinusCircle
            className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0"
            aria-hidden="true"
          />
          <div className="flex flex-col">
            <span className="font-title text-title-sm">Dépôt Snap / Flatpak : non configuré</span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Seuls les paquets APT Ubuntu sont suivis sur cet hôte.
            </span>
          </div>
        </div>
        <div className="p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-gutter-sm">
          <HelpCircle
            className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0"
            aria-hidden="true"
          />
          <div className="flex flex-col">
            <span className="font-title text-title-sm">
              Mises à jour firmware (fwupd) : donnée indisponible
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Le démon LVFS n&apos;a pas répondu lors de la dernière collecte.
            </span>
          </div>
        </div>
      </section>
    </>
  );
}
