import { CheckCircle2, Eye, MinusCircle, XCircle } from 'lucide-react';
import { api } from '../../api/client';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { useApiData } from '../../hooks/useApiData';
import { formatNumberFr } from '../../lib/format';

export function SitesView() {
  const sites = useApiData(() => api.getSites(), []);
  const list = sites.data?.data ?? [];
  const meta = sites.data?.meta;
  const warning = typeof meta?.warning === 'string' ? meta.warning : null;
  const unavailable = meta?.status === 'unavailable';

  const onlineSites = list.filter((s) => s.status === 'online');
  const offlineSites = list.filter((s) => s.status === 'offline');
  const latencyValues = onlineSites
    .map((s) => s.latency_ms)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgLatency =
    latencyValues.length > 0
      ? latencyValues.reduce((acc, v) => acc + v, 0) / latencyValues.length
      : null;
  const tlsValues = onlineSites
    .map((s) => s.tls_days_left)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const minTls = tlsValues.length > 0 ? Math.min(...tlsValues) : null;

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
          <span>GET /api/v1/sites · lecture seule</span>
        </span>
      </div>

      {sites.loading && !sites.data ? (
        <LoadingState label="Chargement des sites…" />
      ) : sites.error ? (
        <ErrorState message={sites.error} onRetry={sites.reload} />
      ) : (
        <>
          {warning && (
            <div
              role="status"
              className="p-gutter-md rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container font-body text-body-sm"
            >
              {warning}
            </div>
          )}

          <section className="grid grid-cols-2 lg:grid-cols-3 gap-gutter-sm lg:gap-gutter-md">
            <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Sites en ligne
              </span>
              <span className="font-mono text-mono-lg tabular-nums text-success">
                {unavailable ? 'Indisponible' : `${onlineSites.length} / ${list.length}`}
              </span>
            </article>
            <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Temps de réponse moyen
              </span>
              <span className="font-mono text-mono-lg tabular-nums">
                {avgLatency !== null ? `${formatNumberFr(avgLatency)} ms` : 'Indisponible'}
              </span>
            </article>
            <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Prochaine expiration TLS
              </span>
              <span className="font-mono text-mono-lg tabular-nums">
                {minTls !== null ? `${minTls} jours` : 'Indisponible'}
              </span>
            </article>
          </section>

          {list.length === 0 ? (
            <EmptyState
              message={
                unavailable
                  ? 'Liste des sites indisponible.'
                  : 'Aucun site surveillé n’est configuré (variable MONITORED_SITES).'
              }
            />
          ) : (
            <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                <h2 className="font-title text-title-sm">Services exposés</h2>
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {offlineSites.length} hors ligne
                </span>
              </div>
              <div className="overflow-x-auto">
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
                    {list.map((site) => {
                      const muted = site.status === 'unavailable' || site.status === 'unconfigured';
                      return (
                        <tr key={site.id}>
                          <td
                            className={`py-gutter-sm pr-gutter-md whitespace-nowrap ${
                              muted ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant' : ''
                            }`}
                          >
                            {site.domain}
                          </td>
                          <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">
                            {site.status === 'online' ? (
                              <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{site.status_label}</span>
                              </span>
                            ) : site.status === 'offline' ? (
                              <span className="inline-flex items-center gap-gutter-xs text-danger font-label text-label-sm">
                                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{site.status_label}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                                <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{site.status_label || 'Non configuré'}</span>
                              </span>
                            )}
                          </td>
                          <td className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                            {site.latency_ms !== null ? `${formatNumberFr(site.latency_ms)} ms` : 'Indisponible'}
                          </td>
                          <td className="py-gutter-sm tabular-nums whitespace-nowrap">
                            {site.tls_label || 'Indisponible'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
