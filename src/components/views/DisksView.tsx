import { CheckCircle2, Eye, HelpCircle, TriangleAlert } from 'lucide-react';
import { api } from '../../api/client';
import { PhysicalDiskDto } from '../../api/types';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { useApiData } from '../../hooks/useApiData';
import { formatNumberFr } from '../../lib/format';

function smartLabel(disk: PhysicalDiskDto): string {
  if (disk.status === 'ok') return 'SMART OK';
  if (disk.status === 'warning') return 'SMART en alerte';
  return 'Indisponible';
}

function unavailableValue(value: string | null | undefined): string {
  if (!value || value === '—' || value === '-') return 'Indisponible';
  return value;
}

export function DisksView() {
  const disks = useApiData(() => api.getDisks(), []);
  const settings = useApiData(() => api.getNotificationSettings(), []);
  const warnings = Array.isArray(disks.data?.meta?.warnings)
    ? (disks.data?.meta?.warnings as unknown[]).filter((w): w is string => typeof w === 'string')
    : [];
  const threshold = settings.data?.disk_alert_threshold ?? null;
  const data = disks.data?.data;
  const physical = data?.physical ?? [];
  const partitions = data?.partitions ?? [];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Disques &amp; SMART
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Santé matérielle SMART, températures et occupation des partitions. Consultation seule.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Eye className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          <span>GET /api/v1/storage/disks · lecture seule</span>
        </span>
      </div>

      {disks.loading && !disks.data ? (
        <LoadingState label="Chargement des disques…" />
      ) : disks.error ? (
        <ErrorState message={disks.error} onRetry={disks.reload} />
      ) : (
        <>
          {warnings.length > 0 && (
            <div
              role="status"
              className="p-gutter-md rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container font-body text-body-sm"
            >
              {warnings.join(' ')}
            </div>
          )}

          <section className="flex flex-col gap-gutter-sm">
            <h2 className="font-title text-title-sm">Disques physiques</h2>
            {physical.length === 0 ? (
              <EmptyState message="Aucun disque physique retourné par l’API." />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
                {physical.map((disk) => {
                  const isUnavailable = disk.status === 'unavailable';
                  return (
                    <article
                      key={disk.id}
                      className={`p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border flex flex-col gap-gutter-sm ${
                        isUnavailable
                          ? 'border-dashed border-light-outline dark:border-dark-outline'
                          : 'border-light-outline dark:border-dark-outline'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-gutter-xs">
                        <span
                          className={`font-mono text-mono-md ${
                            isUnavailable
                              ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                              : ''
                          }`}
                        >
                          {disk.device}
                        </span>
                        {disk.status === 'ok' ? (
                          <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{smartLabel(disk)}</span>
                          </span>
                        ) : disk.status === 'warning' ? (
                          <span className="inline-flex items-center gap-gutter-xs text-warning font-label text-label-sm shrink-0">
                            <TriangleAlert className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{smartLabel(disk)}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm shrink-0">
                            <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{smartLabel(disk)}</span>
                          </span>
                        )}
                      </div>
                      <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {disk.model || 'Modèle indisponible'} · {disk.size_label || 'Indisponible'}
                      </span>
                      <div className="flex items-center justify-between font-mono text-mono-sm pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
                        <span>
                          Temp. : {disk.temp_c !== null ? `${formatNumberFr(disk.temp_c, 0)} °C` : 'Indisponible'}
                        </span>
                        <span>{disk.status === 'unavailable' ? 'Indisponible' : unavailableValue(disk.wear)}</span>
                      </div>
                      {disk.note && (
                        <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                          {disk.note}
                        </span>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section
            aria-label="Partitions et occupation"
            className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
              <h2 className="font-title text-title-sm">Occupation des partitions</h2>
              {threshold !== null && (
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Seuil d&apos;alerte : {threshold} %
                </span>
              )}
            </div>
            {partitions.length === 0 ? (
              <EmptyState message="Aucune partition configurée ou retournée par l’API." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                      <th className="py-gutter-xs pr-gutter-md">Point de montage</th>
                      <th className="py-gutter-xs pr-gutter-md">Occupation</th>
                      <th className="py-gutter-xs pr-gutter-md">Tendance (7 j)</th>
                      <th className="py-gutter-xs">État</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {partitions.map((p) => {
                      const hasUsage = p.configured && p.available && p.used_pct !== null;
                      const isAlert =
                        threshold !== null && hasUsage && p.used_pct !== null && p.used_pct >= threshold;
                      return (
                        <tr
                          key={p.mount}
                          className={isAlert ? 'bg-light-warning-container/20 dark:bg-dark-warning-container/20' : ''}
                        >
                          <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">
                            {p.mount}
                            {p.device ? (
                              <span className="block text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                {p.device}
                              </span>
                            ) : null}
                          </td>
                          <td
                            className={`py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap ${
                              isAlert ? 'text-warning' : ''
                            }`}
                          >
                            {hasUsage && p.used_pct !== null
                              ? `${formatNumberFr(p.used_pct)} % (${p.display_used} / ${p.display_total})`
                              : 'Indisponible'}
                          </td>
                          <td className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                            {p.trend_7d || 'Indisponible'}
                          </td>
                          <td
                            className={`py-gutter-sm whitespace-nowrap ${
                              isAlert
                                ? 'text-warning font-medium'
                                : p.saturation_tone === 'success'
                                  ? 'text-success'
                                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                            }`}
                          >
                            {p.configured ? p.saturation : 'Non configuré'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
