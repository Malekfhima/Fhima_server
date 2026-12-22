import { CheckCircle2, Eye, HelpCircle } from 'lucide-react';
import { DiskPhysical, PartitionInfo } from '../../types/sentinel';

interface DisksViewProps {
  physicalDisks: DiskPhysical[];
  partitions: PartitionInfo[];
  diskAlertThreshold: number;
}

export function DisksView({ physicalDisks, partitions, diskAlertThreshold }: DisksViewProps) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Disques &amp; SMART
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Santé matérielle SMART, températures, occupation et projection de saturation. Consultation seule.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Eye className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          <span>smartd actif · lecture seule</span>
        </span>
      </div>

      {/* Disques physiques SMART */}
      <section aria-label="Disques physiques" className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        {physicalDisks.map((disk) => {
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
                {isUnavailable ? (
                  <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm shrink-0">
                    <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Donnée indisponible</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>SMART OK</span>
                  </span>
                )}
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {disk.model}
              </span>
              <div
                className={`flex items-center justify-between font-mono text-mono-sm pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant ${
                  isUnavailable
                    ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                    : ''
                }`}
              >
                <span>Temp. : {disk.tempC !== null ? `${disk.tempC} °C` : '—'}</span>
                <span>{disk.wearOrSectors}</span>
              </div>
            </article>
          );
        })}
      </section>

      {/* Partitions et saturation estimée */}
      <section
        aria-label="Partitions et prévision de saturation"
        className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
          <h2 className="font-title text-title-sm">Occupation et saturation estimée</h2>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Seuil d&apos;alerte : {diskAlertThreshold} %
          </span>
        </div>
        {/* Liste mobile (390 px) */}
        <div className="md:hidden flex flex-col gap-gutter-sm">
          {partitions.map((p) => {
            if (!p.configured) {
              return (
                <div
                  key={p.id}
                  className="p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-dashed border-light-outline dark:border-dark-outline flex items-center justify-between gap-gutter-sm"
                >
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {p.label}
                  </span>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                    {p.saturation}
                  </span>
                </div>
              );
            }
            const pct = (p.usedGb / p.totalGb) * 100;
            const isAlert = pct >= diskAlertThreshold;
            return (
              <div key={p.id} className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
                    {p.label}
                  </span>
                  <span
                    className={`font-mono text-mono-sm tabular-nums shrink-0 ${
                      isAlert ? 'text-warning' : 'text-success'
                    }`}
                  >
                    {pct.toFixed(1).replace('.', ',')} % · {p.displayUsed} / {p.displayTotal}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
                  <div
                    className={`h-full rounded-full ${isAlert ? 'bg-warning' : 'bg-success'}`}
                    style={{ width: `${Math.min(100, pct).toFixed(1)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                <th className="py-gutter-xs pr-gutter-md">Point de montage</th>
                <th className="py-gutter-xs pr-gutter-md">Occupation</th>
                <th className="py-gutter-xs pr-gutter-md">Tendance (7 j)</th>
                <th className="py-gutter-xs">Saturation estimée</th>
              </tr>
            </thead>
            <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {partitions.map((p) => {
                if (!p.configured) {
                  return (
                    <tr key={p.id}>
                      <td className="py-gutter-sm pr-gutter-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {p.label}
                      </td>
                      <td className="py-gutter-sm pr-gutter-md tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        —
                      </td>
                      <td className="py-gutter-sm pr-gutter-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        —
                      </td>
                      <td className="py-gutter-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {p.saturation}
                      </td>
                    </tr>
                  );
                }

                const pct = (p.usedGb / p.totalGb) * 100;
                const isAlert = pct >= diskAlertThreshold;

                return (
                  <tr
                    key={p.id}
                    className={
                      isAlert ? 'bg-light-warning-container/20 dark:bg-dark-warning-container/20' : ''
                    }
                  >
                    <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">{p.label}</td>
                    <td
                      className={`py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap ${
                        isAlert ? 'text-warning' : ''
                      }`}
                    >
                      {pct.toFixed(1).replace('.', ',')} % ({p.displayUsed} / {p.displayTotal})
                    </td>
                    <td
                      className={`py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap ${
                        isAlert ? 'text-warning' : ''
                      }`}
                    >
                      {p.trend7d}
                    </td>
                    <td
                      className={`py-gutter-sm whitespace-nowrap ${
                        isAlert
                          ? 'text-warning font-medium'
                          : p.saturationTone === 'success'
                            ? 'text-success'
                            : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      {p.saturation}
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
