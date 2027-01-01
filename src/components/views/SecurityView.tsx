import { HelpCircle } from 'lucide-react';
import { api } from '../../api/client';
import { PageHeader } from '../PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { useApiData } from '../../hooks/useApiData';

/** Qui peut joindre ce port : le serveur seul, le réseau Tailscale, ou tout le réseau. */
function portScope(address: string): 'Local' | 'Tailscale' | 'Réseau' {
  if (address.startsWith('127.') || address === '::1' || address.endsWith('%lo')) return 'Local';
  const second = Number(address.split('.')[1]);
  if (
    address.includes('%tailscale') ||
    address.startsWith('fd7a:115c:a1e0') ||
    (address.startsWith('100.') && second >= 64 && second <= 127)
  ) {
    return 'Tailscale';
  }
  return 'Réseau';
}

const UFW_LABELS: Record<string, string> = { active: 'Actif', inactive: 'Inactif', unknown: 'Inconnu' };

export function SecurityView() {
  const security = useApiData(() => api.getSecurity(), []);
  const data = security.data?.data;
  const warnings = Array.isArray(security.data?.meta?.warnings)
    ? (security.data.meta.warnings as unknown[]).filter((w): w is string => typeof w === 'string')
    : [];

  const jails = data?.fail2ban?.jails ?? null;
  const ports = data?.open_ports ?? null;
  const exposedCount = ports?.filter((row) => portScope(row.address) === 'Réseau').length ?? 0;
  const showProcess = ports?.some((row) => row.process && row.process !== '—') ?? false;
  const ufw = data?.ufw ?? null;
  const sshFailures = data?.ssh_failures_24h ?? null;
  const bannedRows =
    jails?.flatMap((jail) =>
      jail.banned_ips.map((ip) => ({
        ip,
        jail: jail.jail,
        currently: jail.currently_banned,
        total: jail.total_banned,
      }))
    ) ?? [];

  return (
    <>
      <PageHeader
        title="Sécurité"
        description={
          <>
            Échecs SSH, IP bannies par Fail2ban, ports à l&apos;écoute et état UFW. Consultation seule.
          </>
        }
        onRefresh={security.reload}
        refreshing={security.loading}
      />

      {security.loading && !security.data ? (
        <LoadingState label="Chargement de l’état de sécurité…" />
      ) : security.error ? (
        <ErrorState message={security.error} onRetry={security.reload} />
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

          <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-md">
            <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Échecs SSH (24 h)
              </span>
              <span className="font-mono text-mono-lg tabular-nums">
                {sshFailures !== null ? sshFailures : 'Indisponible'}
              </span>
            </article>
            <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                IP bannies (Fail2ban)
              </span>
              <span className={`font-mono text-mono-lg tabular-nums ${bannedRows.length > 0 ? 'text-warning' : ''}`}>
                {jails !== null ? bannedRows.length : 'Indisponible'}
              </span>
            </article>
            <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Ports à l&apos;écoute
              </span>
              <span className="font-mono text-mono-lg tabular-nums">
                {ports !== null ? ports.length : 'Indisponible'}
              </span>
              {ports !== null && (
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {exposedCount} ouvert{exposedCount > 1 ? 's' : ''} sur le réseau
                </span>
              )}
            </article>
            <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Pare-feu UFW
              </span>
              <span className={`font-mono text-mono-lg tabular-nums ${ufw?.status === 'inactive' ? 'text-danger' : ''}`}>
                {ufw !== null ? UFW_LABELS[ufw.status] ?? ufw.status : 'Indisponible'}
              </span>
              {ufw !== null && (
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                  {ufw.rules_count} règle{ufw.rules_count > 1 ? 's' : ''} · {(ufw.default || 'politique inconnue')
                    .replace('deny (incoming)', 'entrant bloqué')
                    .replace('allow (incoming)', 'entrant autorisé')
                    .replace('allow (outgoing)', 'sortant autorisé')
                    .replace('deny (outgoing)', 'sortant bloqué')
                    .replace(/, \w+ \(routed\)/, '')}
                </span>
              )}
            </article>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-start">
            <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-sm">IP bannies par Fail2ban</h2>
              {jails === null ? (
                <EmptyState message="Fail2ban : Indisponible." />
              ) : jails.length === 0 ? (
                <EmptyState message="Aucune prison Fail2ban active." />
              ) : bannedRows.length === 0 ? (
                <EmptyState message="Aucune adresse IP bannie." />
              ) : (
                <div className="overflow-auto max-h-[480px]">
                  <table className="rtable w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                        <th className="py-gutter-xs pr-gutter-md">Adresse IP</th>
                        <th className="py-gutter-xs pr-gutter-md">Prison</th>
                        <th className="py-gutter-xs">Bannies (actuelles / total)</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                      {bannedRows.map((row) => (
                        <tr key={`${row.jail}-${row.ip}`}>
                          <td data-label="Adresse IP" className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">{row.ip}</td>
                          <td data-label="Prison" className="py-gutter-sm pr-gutter-md whitespace-nowrap">{row.jail}</td>
                          <td data-label="Bannies (actuelles / total)" className="py-gutter-sm tabular-nums whitespace-nowrap">
                            {row.currently} / {row.total}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-sm">Ports à l&apos;écoute</h2>
              {ports === null ? (
                <EmptyState message="Liste des ports : Indisponible." />
              ) : ports.length === 0 ? (
                <EmptyState message="Aucun port à l’écoute retourné par l’API." />
              ) : (
                <div className="overflow-auto max-h-[480px]">
                  <table className="rtable w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                        <th className="py-gutter-xs pr-gutter-md">Port</th>
                        <th className="py-gutter-xs pr-gutter-md">Adresse</th>
                        <th className="py-gutter-xs pr-gutter-md">Accessible depuis</th>
                        {showProcess && <th className="py-gutter-xs">Processus</th>}
                      </tr>
                    </thead>
                    <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                      {ports.map((row, index) => (
                        <tr key={`${row.proto}-${row.address}-${row.port}-${index}`}>
                          <td data-label="Port" className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                            {row.port}/{row.proto}
                          </td>
                          <td data-label="Adresse" className="py-gutter-sm pr-gutter-md whitespace-nowrap">{row.address}</td>
                          <td data-label="Accessible depuis" className="py-gutter-sm pr-gutter-md whitespace-nowrap">
                            <span
                              className={`font-label text-label-sm ${
                                portScope(row.address) === 'Réseau'
                                  ? 'text-warning'
                                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                              }`}
                            >
                              {portScope(row.address)}
                            </span>
                          </td>
                          {showProcess && (
                            <td data-label="Processus" className="py-gutter-sm whitespace-nowrap">
                              {row.process}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          {(jails === null || ports === null || ufw === null || sshFailures === null) && (
          <div className="p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-dashed border-light-outline dark:border-dark-outline flex items-center gap-gutter-sm">
            <HelpCircle
              className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0"
              aria-hidden="true"
            />
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Données non fournies par l’API (journal SSH, Fail2ban, ports, UFW) affichées comme
              « Indisponible ».
            </span>
          </div>
          )}
        </>
      )}
    </>
  );
}
