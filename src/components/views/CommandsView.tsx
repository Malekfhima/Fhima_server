import { useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, Copy, Play, SquareTerminal, TriangleAlert } from 'lucide-react';
import { api } from '../../api/client';
import { CommandCatalogItemDto, CommandParamDto, CommandRunDto } from '../../api/types';
import { FeedbackState, RouteId } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';
import { PageHeader } from '../PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { errorMessage, useApiData } from '../../hooks/useApiData';
import { formatDateTimeFr } from '../../lib/format';

interface CommandsViewProps {
  onNavigate: (route: RouteId) => void;
}

function defaultsFor(cmd: CommandCatalogItemDto): Record<string, string> {
  const values: Record<string, string> = {};
  for (const p of cmd.params) {
    if (p.type === 'enum') {
      values[p.name] = p.choices && p.choices.length > 0 ? p.choices[0] : '';
    } else if (p.type === 'integer') {
      values[p.name] = String(p.default ?? p.min ?? '');
    } else {
      values[p.name] = '';
    }
  }
  return values;
}

function parseParams(
  cmd: CommandCatalogItemDto,
  values: Record<string, string>
): Record<string, string | number> {
  const params: Record<string, string | number> = {};
  for (const p of cmd.params) {
    const raw = values[p.name];
    if (raw === undefined || raw === '') continue;
    params[p.name] = p.type === 'integer' ? Number(raw) : raw;
  }
  return params;
}

function renderParamInput(
  param: CommandParamDto,
  value: string,
  onChange: (next: string) => void
) {
  if (param.type === 'enum') {
    return (
      <select
        id={`param-${param.name}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm focus:border-accent focus:outline-none"
      >
        {(param.choices ?? []).map((choice) => (
          <option key={choice} value={choice}>
            {choice}
          </option>
        ))}
      </select>
    );
  }
  if (param.type === 'integer') {
    return (
      <input
        id={`param-${param.name}`}
        type="number"
        min={param.min}
        max={param.max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm focus:border-accent focus:outline-none"
      />
    );
  }
  return (
    <input
      id={`param-${param.name}`}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      pattern={param.pattern}
      maxLength={param.max_length}
      title={param.pattern ? `Format attendu : ${param.pattern}` : undefined}
      placeholder={param.pattern ? 'Saisie libre validée par le serveur' : undefined}
      className="w-full px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm focus:border-accent focus:outline-none"
    />
  );
}

const PARAM_LABELS: Record<string, string> = { service: 'Service', lines: 'Nombre de lignes' };

export function CommandsView({ onNavigate }: CommandsViewProps) {
  const catalog = useApiData(() => api.getCommands(), []);
  const history = useApiData(() => api.getCommandHistory(50), []);
  const commands = catalog.data ?? [];
  const [selectedId, setSelectedId] = useState<string>('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [latestOutput, setLatestOutput] = useState<CommandRunDto | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const selected = useMemo(
    () => commands.find((c) => c.id === selectedId) ?? commands[0] ?? null,
    [commands, selectedId]
  );

  useEffect(() => {
    if (!selected || selected.id === selectedId) return;
    setSelectedId(selected.id);
    setValues(defaultsFor(selected));
  }, [selected, selectedId]);

  const selectCommand = (id: string) => {
    setSelectedId(id);
    const cmd = commands.find((c) => c.id === id);
    if (cmd) setValues(defaultsFor(cmd));
  };

  const historyList = history.data ?? [];

  const handleRun = async () => {
    if (!selected) return;
    setRunning(true);
    setFeedback(null);
    try {
      const exec = await api.runCommand(selected.id, parseParams(selected, values));
      setLatestOutput(exec);
      setFeedback({
        tone: exec.exit_code === 0 ? 'success' : 'warning',
        message:
          exec.exit_code === 0
            ? `Commande exécutée en ${exec.duration}.`
            : `Commande terminée avec le code ${exec.exit_code}.`,
      });
      history.reload();
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = async () => {
    if (!latestOutput) return;
    try {
      await navigator.clipboard.writeText(latestOutput.output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Presse-papiers indisponible.
    }
  };

  const paramsSummary = selected
    ? Object.entries(values)
        .map(([k, v]) => `${k}=${v}`)
        .join(' ')
    : '';

  return (
    <>
      <PageHeader
        title="Commandes prédéfinies"
        description={
          <>
            Catalogue de commandes autorisées (lecture seule incluse). Paramètres validés par le serveur ; la saisie libre est contrôlée.
          </>
        }
        meta={catalog.data ? `${commands.length} commandes` : undefined}
      >
        {/* Terminal ttyd sur le même hôte, port 8443 (HTTPS), nouvel onglet. */}
        <a
          href={`https://${window.location.hostname}:8443`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change whitespace-nowrap"
        >
          <SquareTerminal className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Terminal</span>
        </a>
      </PageHeader>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-start">
        <div className="lg:col-span-5 flex flex-col gap-gutter-md">
          <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between">
              <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                Configurer et exécuter
              </h2>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {selected?.id ?? ''}
              </span>
            </header>

            {catalog.loading && !catalog.data ? (
              <LoadingState label="Chargement du catalogue…" />
            ) : catalog.error ? (
              <ErrorState message={catalog.error} onRetry={catalog.reload} />
            ) : commands.length === 0 ? (
              <EmptyState message="Aucune commande prédéfinie dans le catalogue." />
            ) : selected ? (
              <>
                <div className="flex flex-col gap-gutter-sm">
                  <label htmlFor="cmd-select" className="font-label text-label-md">
                    Commande autorisée
                  </label>
                  <select
                    id="cmd-select"
                    value={selected.id}
                    onChange={(e) => selectCommand(e.target.value)}
                    className="w-full px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm focus:border-accent focus:outline-none"
                  >
                    {commands.map((cmd) => (
                      <option key={cmd.id} value={cmd.id}>
                        {cmd.label}
                      </option>
                    ))}
                  </select>
                  {selected.description && (
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {selected.description}
                    </span>
                  )}
                </div>

                {selected.params.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                    {selected.params.map((param) => (
                      <div key={param.name} className="flex flex-col gap-gutter-xs">
                        <label htmlFor={`param-${param.name}`} className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {PARAM_LABELS[param.name] ?? param.name}
                          {param.required ? ' *' : ''}
                        </label>
                        {renderParamInput(param, values[param.name] ?? '', (next) =>
                          setValues((prev) => ({ ...prev, [param.name]: next }))
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-gutter-sm rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-gutter-sm overflow-x-auto">
                  <code className="font-mono text-mono-sm text-accent whitespace-nowrap">
                    {selected.id}
                    {paramsSummary ? ` · ${paramsSummary}` : ''}
                  </code>
                </div>

                <button
                  type="button"
                  disabled={running}
                  onClick={() => setConfirmOpen(true)}
                  className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change disabled:opacity-40"
                >
                  <Play className="w-4 h-4" aria-hidden="true" />
                  <span>{running ? 'Exécution…' : 'Exécuter la commande'}</span>
                </button>
              </>
            ) : null}
          </article>
        </div>

        <div className="lg:col-span-7 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline overflow-hidden flex flex-col">
          <header className="px-gutter-md py-gutter-sm border-b border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                Sortie (lecture seule)
              </span>
              {latestOutput && (
                <span
                  className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full font-mono text-mono-sm ${
                    latestOutput.exit_code === 0
                      ? 'bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container'
                      : 'bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container'
                  }`}
                >
                  {latestOutput.exit_code === 0 ? (
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <TriangleAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    Code {latestOutput.exit_code} · {latestOutput.duration}
                  </span>
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={!latestOutput}
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40"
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

          {latestOutput && (
            <div className="px-gutter-md py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant break-all">
              {latestOutput.command_line} · {formatDateTimeFr(latestOutput.timestamp)}
            </div>
          )}
          <pre className="p-gutter-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface overflow-x-auto leading-relaxed min-h-[168px] whitespace-pre-wrap break-words">
            {latestOutput?.output || 'Sélectionnez une commande prédéfinie puis exécutez-la pour voir sa sortie.'}
          </pre>
        </div>
      </section>

      <section
        aria-label="Historique des exécutions"
        className="rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline overflow-hidden"
      >
        <header className="px-gutter-md py-gutter-sm border-b border-light-outline dark:border-dark-outline flex items-center justify-between gap-gutter-sm">
          <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
            Historique récent
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('audit')}
            className="font-label text-label-sm text-accent hover:underline whitespace-nowrap"
          >
            Voir tout l&apos;audit
          </button>
        </header>
        <div className="p-gutter-sm lg:p-gutter-md">
          {history.loading && !history.data ? (
            <LoadingState label="Chargement de l’historique…" />
          ) : history.error ? (
            <ErrorState message={history.error} onRetry={history.reload} />
          ) : historyList.length === 0 ? (
            <EmptyState message="Aucune commande exécutée pour le moment." />
          ) : (
            <div className="overflow-x-auto">
              <table className="rtable rtable-flush w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container-low">
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Horodatage</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Commande &amp; paramètres</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Utilisateur</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Résultat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {historyList.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setLatestOutput(row)}
                      className="hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high cursor-pointer transition-colors duration-state-change"
                    >
                      <td data-label="Horodatage" className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                        {formatDateTimeFr(row.timestamp)}
                      </td>
                      <td data-label="Commande & paramètres" className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                        {row.command_line}
                      </td>
                      <td data-label="Utilisateur" className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                        {row.user}
                      </td>
                      <td data-label="Résultat" className="px-gutter-md py-gutter-sm whitespace-nowrap">
                        {row.exit_code === 0 ? (
                          <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Réussie ({row.exit_code})</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-gutter-xs text-warning font-label text-label-sm">
                            <TriangleAlert className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Code ({row.exit_code})</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <ConfirmModal
        open={confirmOpen}
        icon={<Play className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />}
        title="Exécuter cette commande ?"
        target={selected ? `${selected.id}${paramsSummary ? ` · ${paramsSummary}` : ''}` : ''}
        consequence="Conséquence : la commande prédéfinie est exécutée sur l’hôte avec les paramètres validés. La sortie est enregistrée et l’action est inscrite au journal d’audit."
        confirmLabel={running ? 'Exécution…' : 'Confirmer l’exécution'}
        onConfirm={() => {
          setConfirmOpen(false);
          void handleRun();
        }}
        onClose={() => setConfirmOpen(false)}
      />
    </>
  );
}
