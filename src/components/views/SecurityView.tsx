import { HelpCircle, MinusCircle, ShieldCheck } from 'lucide-react';
import { BANNED_IPS, OPEN_PORTS } from '../../data/initialState';

export function SecurityView() {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Sécurité
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Échecs SSH, IP bannies par Fail2ban et ports ouverts à l&apos;écoute. Consultation seule.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <ShieldCheck className="w-3.5 h-3.5 text-success" aria-hidden="true" />
          <span>UFW actif · Fail2ban actif</span>
        </span>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-3 gap-gutter-sm lg:gap-gutter-md">
        <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Échecs SSH (24 h)
          </span>
          <span className="font-mono text-mono-lg tabular-nums">14</span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Clé publique uniquement
          </span>
        </article>
        <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            IP bannies (Fail2ban)
          </span>
          <span className="font-mono text-mono-lg tabular-nums text-warning">
            {BANNED_IPS.length}
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Prison : sshd
          </span>
        </article>
        <article className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Ports ouverts
          </span>
          <span className="font-mono text-mono-lg tabular-nums">{OPEN_PORTS.length}</span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            0 exposition non autorisée
          </span>
        </article>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-sm">IP bannies par Fail2ban</h2>
          {/* Liste mobile (390 px) */}
          <div className="md:hidden flex flex-col gap-gutter-xs font-mono text-mono-sm">
            {BANNED_IPS.map((row) => (
              <div
                key={row.ip}
                className="flex justify-between gap-gutter-sm pb-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant last:border-0 last:pb-0"
              >
                <span className="tabular-nums">{row.ip}</span>
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {row.expires}
                </span>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                  <th className="py-gutter-xs pr-gutter-md">Adresse IP</th>
                  <th className="py-gutter-xs pr-gutter-md">Prison</th>
                  <th className="py-gutter-xs">Expiration</th>
                </tr>
              </thead>
              <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {BANNED_IPS.map((row) => (
                  <tr key={row.ip}>
                    <td className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                      {row.ip}
                    </td>
                    <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">{row.jail}</td>
                    <td className="py-gutter-sm tabular-nums whitespace-nowrap">{row.expires}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-sm">Ports ouverts (ss / ufw)</h2>
          {/* Liste mobile (390 px) */}
          <div className="md:hidden flex flex-col gap-gutter-xs font-mono text-mono-sm">
            {OPEN_PORTS.map((row) => (
              <div
                key={row.port}
                className="flex justify-between gap-gutter-sm pb-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant last:border-0 last:pb-0"
              >
                <span>
                  {row.port} ({row.service})
                </span>
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {row.iface}
                </span>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                  <th className="py-gutter-xs pr-gutter-md">Port</th>
                  <th className="py-gutter-xs pr-gutter-md">Service</th>
                  <th className="py-gutter-xs">Interface</th>
                </tr>
              </thead>
              <tbody className="font-mono text-mono-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {OPEN_PORTS.map((row) => (
                  <tr key={row.port}>
                    <td className="py-gutter-sm pr-gutter-md tabular-nums whitespace-nowrap">
                      {row.port}
                    </td>
                    <td className="py-gutter-sm pr-gutter-md whitespace-nowrap">{row.service}</td>
                    <td className="py-gutter-sm whitespace-nowrap">{row.iface}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        <div className="p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-dashed border-light-outline dark:border-dark-outline flex items-center gap-gutter-sm">
          <MinusCircle
            className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0"
            aria-hidden="true"
          />
          <div className="flex flex-col">
            <span className="font-title text-title-sm">CrowdSec : non configuré</span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Aucun agent CrowdSec détecté ; Fail2ban assure le blocage actif.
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
              Géolocalisation IP : donnée indisponible
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Base GeoIP hors ligne non synchronisée.
            </span>
          </div>
        </div>
      </section>
    </>
  );
}
