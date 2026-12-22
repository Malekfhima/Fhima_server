import { CheckCircle2, Eye, HelpCircle, MinusCircle, XCircle } from 'lucide-react';
import { HostedSite } from '../../types/sentinel';

interface SitesViewProps {
  sites: HostedSite[];
}

export function SitesView({ sites }: SitesViewProps) {
  const onlineSites = sites.filter((s) => s.status === 'online');
  const avgLatency =
    onlineSites.length > 0
      ? Math.round(
          onlineSites.reduce((acc, s) => acc + (s.latencyMs ?? 0), 0) / onlineSites.length
        )
      : 0;
  const minTls = onlineSites.reduce<number | null>(
    (min, s) =>
      s.tlsDaysLeft === null ? min : min === null ? s.tlsDaysLeft : Math.min(min, s.tlsDaysLeft),
    null
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Sites &amp; TLS
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Disponibilité HTTP/HTTPS, temps de réponse et expiration des certificats TLS. Consultation seule.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Eye className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          <span>Reverse proxy Caddy · lecture seule</span>
        </span>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-3 gap-gutter-sm lg:gap-gutter-md">
        <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Sites en ligne
          </span>
          <span className="font-mono text-mono-lg tabular-nums text-success">
            {onlineSites.length} / {sites.length}
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            0 hors ligne
          </span>
        </article>
        <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Temps de réponse moyen
          </span>
          <span className="font-mono text-mono-lg tabular-nums">{avgLatency} ms</span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Sonde locale · 60 s
          </span>
        </article>
        <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Prochaine expiration TLS
          </span>
          <span className="font-mono text-mono-lg tabular-nums">
            {minTls !== null ? `${minTls} jours` : '—'}
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Renouvellement auto ACME
          </span>
        </article>
      </section>

      <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
        <h2 className="font-title text-title-sm">Services exposés</h2>
        {/* Liste mobile (390 px) */}
        <div className="md:hidden flex flex-col gap-gutter-sm">
          {sites.map((site) => {
            const muted = site.status === 'unavailable' || site.status === 'unconfigured';
            return (
              <div
                key={site.id}
                className={`p-gutter-sm rounded border flex items-center justify-between gap-gutter-sm ${
                  muted
                    ? 'bg-light-surface-container-low dark:bg-dark-surface-container-low border-dashed border-light-outline dark:border-dark-outline'
                    : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline dark:border-dark-outline'
                }`}
              >
                <div className="flex flex-col min-w-0">
                  <span
                    className={`font-mono text-mono-sm truncate ${
                      muted
                        ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        : 'text-light-on-surface dark:text-dark-on-surface'
                    }`}
                  >
                    {site.domain}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {site.latencyMs !== null ? `${site.latencyMs} ms` : '—'} · {site.tlsLabel}
                  </span>
                </div>
                {site.status === 'online' ? (
                  <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{site.statusLabel}</span>
                  </span>
                ) : site.status === 'offline' ? (
                  <span className="inline-flex items-center gap-gutter-xs text-danger font-label text-label-sm shrink-0">
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{site.statusLabel}</span>
                  </span>
                ) : (
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                    {site.statusLabel}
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
                <th className="py-gutter-xs pr-gutter-md">Domaine</th>
                <th className="py-gutter-xs pr-gutter-md">Disponibilité</th>
                <th className="py-gutter-xs pr-gutter-md">Temps de réponse</th>
                <th className="py-gutter-xs">Certificat TLS</th>
              </tr>
            </thead>
            <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {sites.map((site) => {
                const muted = site.status === 'unavailable' || site.status === 'unconfigured';
                return (
                  <tr key={site.id}>
                    <td
                      className={`py-gutter-sm pr-gutter-md whitespace-nowrap ${
                        muted
                          ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          : ''
                      }`}
                    >
                      {site.domain}
                    </td>
                    <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">
                      {site.status === 'online' ? (
                        <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{site.statusLabel}</span>
                        </span>
                      ) : site.status === 'offline' ? (
                        <span className="inline-flex items-center gap-gutter-xs text-danger font-label text-label-sm">
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{site.statusLabel}</span>
                        </span>
                      ) : site.status === 'unavailable' ? (
                        <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                          <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{site.statusLabel}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                          <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{site.statusLabel}</span>
                        </span>
                      )}
                    </td>
                    <td
                      className={`py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap ${
                        muted
                          ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          : ''
                      }`}
                    >
                      {site.latencyMs !== null ? `${site.latencyMs} ms` : '—'}
                    </td>
                    <td
                      className={`py-gutter-sm tabular-nums whitespace-nowrap ${
                        muted
                          ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          : ''
                      }`}
                    >
                      {site.tlsLabel}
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
