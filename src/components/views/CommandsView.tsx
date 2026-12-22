import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, Play, ShieldCheck } from 'lucide-react';
import { PREDEFINED_COMMANDS } from '../../data/initialState';
import { CommandExecution, CommandId, RouteId } from '../../types/sentinel';

interface CommandsViewProps {
  commandHistory: CommandExecution[];
  initialService?: string;
  onExecuteCommand: (
    commandId: CommandId,
    params: { service: string; lines: string; partition: string }
  ) => CommandExecution;
  onNavigate: (route: RouteId) => void;
}

export function CommandsView({
  commandHistory,
  initialService,
  onExecuteCommand,
  onNavigate,
}: CommandsViewProps) {
  const [selectedCmd, setSelectedCmd] = useState<CommandId>('journalctl');
  const [service, setService] = useState(initialService || 'docker');
  const [lines, setLines] = useState('50');
  const [partition, setPartition] = useState('/var/lib/docker');
  const [latestOutput, setLatestOutput] = useState<CommandExecution | null>(
    commandHistory[0] ?? null
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialService) {
      setSelectedCmd('journalctl');
      setService(initialService);
    }
  }, [initialService]);

  const cmdMeta = PREDEFINED_COMMANDS.find((c) => c.id === selectedCmd)!;

  const previewLine = (() => {
    switch (selectedCmd) {
      case 'journalctl':
        return `journalctl -u ${service}.service -n ${lines} --no-pager`;
      case 'df':
        return `df -h ${partition}`;
      case 'docker-ps':
        return 'docker ps --format "table {{.Names}}\\t{{.Status}}\\t{{.Ports}}"';
      case 'ufw':
        return 'ufw status verbose';
      case 'tailscale':
        return 'tailscale status';
    }
  })();

  const handleRun = () => {
    const exec = onExecuteCommand(selectedCmd, { service, lines, partition });
    setLatestOutput(exec);
  };

  const handleCopy = async () => {
    if (!latestOutput) return;
    try {
      await navigator.clipboard.writeText(latestOutput.output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            <span className="sm:hidden">Commandes</span>
            <span className="hidden sm:inline">Commandes prédéfinies</span>
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Catalogue fermé de commandes autorisées avec paramètres contraints. Aucun champ de commande libre.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <ShieldCheck className="w-3.5 h-3.5 text-success" aria-hidden="true" />
          <span className="sm:hidden">Catalogue</span>
          <span className="hidden sm:inline">Exécution auditée · sans shell</span>
        </span>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-start">
        {/* Colonne gauche */}
        <div className="lg:col-span-5 flex flex-col gap-gutter-md">
          <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between">
              <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                Configurer et exécuter
              </h2>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {PREDEFINED_COMMANDS.length} commandes
              </span>
            </header>

            <div className="flex flex-col gap-gutter-sm">
              <label
                htmlFor="cmd-select"
                className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
              >
                Commande autorisée
              </label>
              <select
                id="cmd-select"
                value={selectedCmd}
                onChange={(e) => setSelectedCmd(e.target.value as CommandId)}
                className="w-full px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm focus:border-accent focus:outline-none"
              >
                {PREDEFINED_COMMANDS.map((cmd) => (
                  <option key={cmd.id} value={cmd.id}>
                    {cmd.label}
                  </option>
                ))}
              </select>
            </div>

            {cmdMeta.requiresService && (
              <div className="grid grid-cols-2 gap-gutter-sm">
                <div className="flex flex-col gap-gutter-xs">
                  <label
                    htmlFor="param-service"
                    className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    Service cible
                  </label>
                  <select
                    id="param-service"
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    className="w-full px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm focus:border-accent focus:outline-none"
                  >
                    <option value="docker">docker.service</option>
                    <option value="ssh">ssh.service</option>
                    <option value="tailscaled">tailscaled.service</option>
                    <option value="ufw">ufw.service</option>
                  </select>
                </div>

                <div className="flex flex-col gap-gutter-xs">
                  <label
                    htmlFor="param-lines"
                    className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    Nombre de lignes
                  </label>
                  <select
                    id="param-lines"
                    value={lines}
                    onChange={(e) => setLines(e.target.value)}
                    className="w-full px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm focus:border-accent focus:outline-none"
                  >
                    <option value="50">50 dernières</option>
                    <option value="100">100 dernières</option>
                    <option value="200">200 dernières</option>
                  </select>
                </div>
              </div>
            )}

            {cmdMeta.requiresPartition && (
              <div className="flex flex-col gap-gutter-xs">
                <label
                  htmlFor="param-partition"
                  className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  Point de montage
                </label>
                <select
                  id="param-partition"
                  value={partition}
                  onChange={(e) => setPartition(e.target.value)}
                  className="w-full px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm focus:border-accent focus:outline-none"
                >
                  <option value="/var/lib/docker">/var/lib/docker</option>
                  <option value="/">/ (Système)</option>
                  <option value="/mnt/nas-data">/mnt/nas-data</option>
                </select>
              </div>
            )}

            <div className="p-gutter-sm rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-gutter-sm overflow-x-auto">
              <code className="font-mono text-mono-sm text-accent whitespace-nowrap">
                {previewLine}
              </code>
            </div>

            <button
              type="button"
              onClick={handleRun}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span className="sm:hidden">Exécuter</span>
              <span className="hidden sm:inline">Exécuter la commande</span>
            </button>
          </article>
        </div>

        {/* Colonne droite : sortie */}
        <div className="lg:col-span-7 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline overflow-hidden flex flex-col">
          <header className="px-gutter-md py-gutter-sm border-b border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                Sortie (lecture seule)
              </span>
              {latestOutput && (
                <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container font-mono text-mono-sm">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Code {latestOutput.exitCode} · {latestOutput.duration}
                  </span>
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                  <span>Copié</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copier</span>
                </>
              )}
            </button>
          </header>

          <pre className="p-gutter-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface overflow-x-auto leading-relaxed min-h-[168px]">
            {latestOutput?.output ?? 'Sélectionnez une commande prédéfinie pour consulter sa sortie.'}
          </pre>
        </div>
      </section>

      {/* Historique */}
      <section
        aria-label="Historique des exécutions"
        className="rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline overflow-hidden"
      >
        <header className="px-gutter-md py-gutter-sm border-b border-light-outline dark:border-dark-outline flex items-center justify-between">
          <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
            Historique récent (journal d&apos;audit)
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('audit')}
            className="font-label text-label-sm text-accent hover:underline"
          >
            Voir tout l&apos;audit
          </button>
        </header>
        {/* Liste mobile (390 px) */}
        <div className="md:hidden flex flex-col">
          {commandHistory.slice(0, 8).map((row) => (
            <button
              key={row.id}
              type="button"
              onClick={() => setLatestOutput(row)}
              className="flex items-center justify-between gap-gutter-sm py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant last:border-0 text-left"
            >
              <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface truncate">
                {row.commandLine}
              </span>
              <span className="font-mono text-mono-sm text-success tabular-nums shrink-0">
                {row.timestamp}
              </span>
            </button>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container-low">
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Horodatage
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Commande &amp; paramètres
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Utilisateur
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Résultat
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {commandHistory.slice(0, 8).map((row) => (
                <tr
                  key={row.id}
                  onClick={() => setLatestOutput(row)}
                  className="hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high cursor-pointer transition-colors duration-state-change"
                >
                  <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                    {row.timestamp}
                  </td>
                  <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                    {row.commandLine}
                  </td>
                  <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                    {row.user}
                  </td>
                  <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                    <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Réussie ({row.exitCode})</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
