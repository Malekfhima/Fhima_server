import { AlertTriangle, Package, RotateCw, ShieldAlert } from 'lucide-react';
import { api } from '../../api/client';
import { AptPackageDto } from '../../api/types';
import { PageHeader } from '../PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { useApiData } from '../../hooks/useApiData';

export function UpdatesView() {
  const updates = useApiData(api.getUpdates, []);
  const summary = updates.data;

  const packages: AptPackageDto[] = summary?.packages ?? [];
  const isSecurity = (pkg: AptPackageDto) => pkg.classification === 'security';

  return (
    <>
      <PageHeader
        title="Mises à jour"
        description={
          <>
            Paquets APT en attente, correctifs de sécurité et statut de redémarrage. Consultation seule.
          </>
        }
        onRefresh={updates.reload}
        refreshing={updates.loading}
      />

      {updates.loading && !updates.data ? (
        <LoadingState label="Chargement des mises à jour…" />
      ) : updates.error ? (
        <ErrorState message={updates.error} onRetry={updates.reload} />
      ) : summary ? (
        <>
          {summary.reboot_required && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-gutter-md p-gutter-md rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container"
            >
              <div className="flex items-center gap-gutter-sm min-w-0">
                <RotateCw className="w-5 h-5 text-warning shrink-0" aria-hidden="true" />
                <div className="flex flex-col">
                  <span className="font-title text-title-sm">Redémarrage système requis</span>
                  <span className="font-body text-body-sm opacity-90">
                    Le fichier /var/run/reboot-required est présent sur l&apos;hôte.
                  </span>
                </div>
              </div>
              <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-warning/40 font-label text-label-sm shrink-0">
                <AlertTriangle className="w-3.5 h-3.5 text-warning" aria-hidden="true" />
                <span>Redémarrage requis</span>
              </span>
            </div>
          )}

          {summary.warning && (
            <div
              role="status"
              className="flex items-start gap-gutter-sm p-gutter-md rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container"
            >
              <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <span className="font-title text-title-sm">Données APT incomplètes</span>
                <span className="font-body text-body-sm break-words">{summary.warning}</span>
              </div>
            </div>
          )}

          <section className="grid grid-cols-2 lg:grid-cols-3 gap-gutter-sm lg:gap-gutter-md">
            <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Paquets en attente
              </span>
              <span className="font-mono text-mono-lg tabular-nums">{summary.count}</span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {summary.status === 'ok' ? 'Liste APT lue sur le serveur' : 'Source APT indisponible'}
              </span>
            </article>
            <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Correctifs de sécurité
              </span>
              <span className={`font-mono text-mono-lg tabular-nums ${summary.security_count > 0 ? 'text-warning' : ''}`}>
                {summary.security_count}
              </span>
              <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{summary.security_count > 0 ? 'À installer en priorité' : 'Aucun en attente'}</span>
              </span>
            </article>
            <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Redémarrage
              </span>
              <span className={`font-mono text-mono-lg ${summary.reboot_required ? 'text-warning' : ''}`}>
                {summary.reboot_required ? 'Requis' : 'Non requis'}
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {summary.reboot_required ? 'À planifier dès que possible' : 'Aucun en attente'}
              </span>
            </article>
          </section>

          <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-sm">Paquets en attente de mise à jour</h2>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Source : APT
              </span>
            </div>

            {packages.length === 0 ? (
              <EmptyState
                message={
                  summary.status === 'ok'
                    ? 'Aucun paquet en attente de mise à jour.'
                    : 'Aucun paquet disponible : source APT indisponible.'
                }
              />
            ) : (
              <>
                {/* Liste mobile (390 px) */}
                <div className="md:hidden flex flex-col gap-gutter-sm">
                  {packages.map((pkg) => (
                    <div
                      key={pkg.id}
                      className="pb-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant last:border-0 last:pb-0 flex items-center justify-between gap-gutter-xs"
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="font-mono text-mono-sm font-medium text-light-on-surface dark:text-dark-on-surface truncate">
                          {pkg.name}
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {pkg.installed_version} → {pkg.target_version}
                        </span>
                      </div>
                      {isSecurity(pkg) ? (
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
                  ))}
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
                      {packages.map((pkg) => (
                        <tr
                          key={pkg.id}
                          className={
                            isSecurity(pkg)
                              ? 'bg-light-warning-container/20 dark:bg-dark-warning-container/20'
                              : ''
                          }
                        >
                          <td className="py-gutter-sm pr-gutter-md font-medium whitespace-nowrap">
                            {pkg.name}
                          </td>
                          <td className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                            {pkg.installed_version}
                          </td>
                          <td className="py-gutter-sm pr-gutter-md tabular-nums text-accent whitespace-nowrap">
                            {pkg.target_version}
                          </td>
                          <td className="py-gutter-sm whitespace-nowrap">
                            {isSecurity(pkg) ? (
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
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </>
      ) : null}
    </>
  );
}
