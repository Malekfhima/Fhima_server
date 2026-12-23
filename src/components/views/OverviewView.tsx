import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  DownloadCloud,
  Globe,
  HardDrive,
  Thermometer,
  WifiOff,
} from 'lucide-react';
import { MetricsSnapshot } from '../../api/types';
import { OverviewSummary } from '../../hooks/useOverviewSummary';
import { LivePoint, StreamStatus } from '../../hooks/useMetricsStream';
import {
  bpsToMbPerS,
  formatBytesFr,
  formatClockFr,
  formatDateTimeFr,
  formatNumberFr,
  formatUptimeFr,
  mbToGb,
} from '../../lib/format';
import { RouteId } from '../../types/sentinel';

interface OverviewViewProps {
  snapshot: MetricsSnapshot | null;
  points: LivePoint[];
  status: StreamStatus;
  lastUpdateAt: number | null;
  summary: OverviewSummary;
  onNavigate: (route: RouteId) => void;
}

type Tone = 'success' | 'warning' | 'muted';

function toneText(tone: Tone): string {
  if (tone === 'success') return 'text-success';
  if (tone === 'warning') return 'text-warning';
  return 'text-light-on-surface-variant dark:text-dark-on-surface-variant';
}

function toneBar(tone: Tone): string {
  if (tone === 'success') return 'bg-success';
  if (tone === 'warning') return 'bg-warning';
  return 'bg-accent';
}

function pctTone(value: number, threshold: number): Tone {
  return value >= threshold ? 'warning' : 'success';
}

function Card({
  title,
  value,
  sub,
  pct,
  tone = 'success',
  statusLabel,
  icon,
}: {
  title: string;
  value: string;
  sub: string;
  pct?: number;
  tone?: Tone;
  statusLabel?: string;
  icon?: React.ReactNode;
}) {
  return (
    <article className="h-full flex flex-col justify-between gap-gutter-xs lg:gap-gutter-sm p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline">
      <header className="flex items-center justify-between gap-gutter-xs">
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {title}
        </span>
        <span className={`inline-flex items-center gap-gutter-xs shrink-0 ${toneText(tone)}`}>
          {icon ?? (
            tone === 'warning' ? (
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            )
          )}
          {statusLabel && <span className="hidden lg:inline font-label text-label-sm">{statusLabel}</span>}
        </span>
      </header>
      <div className="flex flex-col gap-gutter-xs">
        <span className="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">
          {value}
        </span>
        <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
          {sub}
        </span>
      </div>
      {pct !== undefined && (
        <div className="hidden lg:block w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
          <div
            className={`h-full rounded-full ${toneBar(tone)}`}
            style={{ width: `${Math.min(100, Math.max(0, pct)).toFixed(1)}%` }}
          />
        </div>
      )}
    </article>
  );
}

function ChartCard({
  title,
  subtitle,
  ariaLabel,
  xLabels,
  children,
}: {
  title: string;
  subtitle: string;
  ariaLabel: string;
  xLabels: [string, string, string];
  children: React.ReactNode;
}) {
  return (
    <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
      <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">{title}</h2>
          <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {subtitle}
          </span>
        </div>
      </header>
      <div className="w-full h-32 lg:h-44">
        <svg viewBox="0 0 520 160" className="w-full h-full overflow-visible" role="img" aria-label={ariaLabel}>
          {children}
          <text x="36" y="148" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">
            {xLabels[0]}
          </text>
          <text x="256" y="148" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">
            {xLabels[1]}
          </text>
          <text x="476" y="148" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">
            {xLabels[2]}
          </text>
        </svg>
      </div>
    </article>
  );
}

function EmptyChart({ text }: { text: string }) {
  return (
    <g>
      <text x="40" y="20" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">
        100%
      </text>
      <text x="40" y="124" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">
        0%
      </text>
      <text x="270" y="76" textAnchor="middle" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-body" fontSize="12">
        {text}
      </text>
    </g>
  );
}

export function OverviewView({
  snapshot,
  points,
  status,
  lastUpdateAt,
  summary,
  onNavigate,
}: OverviewViewProps) {
  const [hoveredCpuIdx, setHoveredCpuIdx] = useState<number | null>(null);
  const [hoveredNetIdx, setHoveredNetIdx] = useState<number | null>(null);

  const diskThreshold = summary.settings?.disk_alert_threshold ?? 85;
  const ramThreshold = summary.settings?.ram_alert_threshold ?? 90;

  const activeAlerts = (summary.alerts ?? []).filter((a) => !a.acknowledged);

  // --- Courbe CPU (0 à 100 %) ---
  const cpuValues = points.map((p) => p.cpu_pct);
  const buildCpuCoords = (values: number[]) => {
    const startX = 36;
    const endX = 516;
    const topY = 16;
    const bottomY = 124;
    return values.map((v, i) => {
      const ratio = values.length > 1 ? i / (values.length - 1) : 0.5;
      const x = startX + ratio * (endX - startX);
      const y = bottomY - (Math.min(100, Math.max(0, v)) / 100) * (bottomY - topY);
      return { x, y, v };
    });
  };
  const cpuCoords = buildCpuCoords(cpuValues);
  const cpuLineStr = cpuCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const cpuAreaStr = cpuCoords.length > 0 ? `36,124 ${cpuLineStr} 516,124` : '';

  // --- Courbe réseau (Mo/s, échelle dynamique) ---
  const rxMb = points.map((p) => bpsToMbPerS(p.rx_bps));
  const txMb = points.map((p) => bpsToMbPerS(p.tx_bps));
  const netMaxRaw = Math.max(1, ...rxMb, ...txMb);
  const netMax = Math.max(1, Math.ceil(netMaxRaw));
  const buildNetCoords = (values: number[]) => {
    const startX = 44;
    const endX = 516;
    const topY = 16;
    const bottomY = 124;
    return values.map((v, i) => {
      const ratio = values.length > 1 ? i / (values.length - 1) : 0.5;
      const x = startX + ratio * (endX - startX);
      const y = bottomY - (Math.min(netMax, Math.max(0, v)) / netMax) * (bottomY - topY);
      return { x, y, v };
    });
  };
  const rxCoords = buildNetCoords(rxMb);
  const txCoords = buildNetCoords(txMb);
  const rxLineStr = rxCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const txLineStr = txCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const xLabels = (): [string, string, string] => {
    if (points.length === 0) return ['—', '—', '—'];
    if (points.length === 1) {
      const label = formatClockFr(points[0].t);
      return [label, label, label];
    }
    const first = points[0].t;
    const mid = points[Math.floor((points.length - 1) / 2)].t;
    const last = points[points.length - 1].t;
    return [formatClockFr(first), formatClockFr(mid), formatClockFr(last)];
  };

  const cpuAvg = cpuValues.length > 0 ? cpuValues.reduce((sum, value) => sum + value, 0) / cpuValues.length : 0;
  const cpuPeak = cpuValues.length > 0 ? Math.max(...cpuValues) : 0;

  const statusPill = (() => {
    if (status === 'live') {
      return (
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-success-container dark:bg-dark-success-container border border-success/40 text-light-on-success-container dark:text-dark-on-success-container font-label text-label-sm whitespace-nowrap">
          <span className="inline-block w-2 h-2 rounded-full bg-success" aria-hidden="true" />
          <span>Flux direct · SSE</span>
          {lastUpdateAt !== null && (
            <span className="font-mono tabular-nums">· {formatClockFr(lastUpdateAt)}</span>
          )}
        </span>
      );
    }
    if (status === 'error') {
      return (
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/40 text-light-on-warning-container dark:text-dark-on-warning-container font-label text-label-sm whitespace-nowrap">
          <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Flux interrompu · reconnexion…</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm whitespace-nowrap">
        <Activity className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Connexion au flux…</span>
      </span>
    );
  })();

  if (!snapshot) {
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              Vue d&apos;ensemble
            </h1>
            <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Métriques système en direct depuis l&apos;API.
            </p>
          </div>
          {statusPill}
        </div>
        <div className="p-gutter-lg rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col items-center gap-gutter-sm text-center">
          <Activity
            className={`w-5 h-5 ${status === 'error' ? 'text-warning' : 'text-accent animate-pulse'}`}
            aria-hidden="true"
          />
          <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
            {status === 'error'
              ? 'Impossible de recevoir les métriques pour le moment. Nouvelle tentative automatique.'
              : 'En attente des premières métriques…'}
          </span>
        </div>
      </>
    );
  }

  const { cpu, memory, temperature, network, partitions, uptime_s } = snapshot;

  const cpuTier = pctTone(cpu.pct, 90);
  const ramTier = pctTone(memory.ram_pct, ramThreshold);
  const swapTier = pctTone(memory.swap_pct, 80);
  const tempValue = temperature.cpu_c;
  const tempTier: Tone = tempValue === null ? 'muted' : tempValue >= 80 ? 'warning' : 'success';

  const mountedPartitions = partitions;
  const maxPartitionPct = mountedPartitions.reduce(
    (max, p) => (p.used_pct !== null && p.used_pct > max ? p.used_pct : max),
    0
  );
  const partitionsOver = mountedPartitions.filter(
    (p) => p.used_pct !== null && p.used_pct >= diskThreshold
  ).length;

  const lastBackup = summary.lastBackup;
  const updates = summary.updates;
  const sites = summary.sites;
  const sitesItems = sites?.items ?? [];
  const sitesOnline = sitesItems.filter((s) => s.status === 'online').length;
  const latencies = sitesItems.map((s) => s.latency_ms).filter((v): v is number => v !== null);
  const avgLatency = latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : null;

  return (
    <>
      {/* Titre + état du flux */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Vue d&apos;ensemble
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Métriques système en direct depuis l&apos;API · uptime {formatUptimeFr(uptime_s)}.
          </p>
        </div>
        {statusPill}
      </div>

      {summary.error && (
        <div
          role="status"
          className="p-gutter-sm rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/40 text-light-on-warning-container dark:text-dark-on-warning-container font-body text-body-sm"
        >
          Certaines synthèses n&apos;ont pas pu être chargées : {summary.error}
        </div>
      )}

      {/* Alertes actives (API /alerts) */}
      {activeAlerts.length > 0 && (
        <section aria-label="Alertes actives" className="flex flex-col gap-gutter-sm">
          {activeAlerts.map((alert) => {
            const isError = alert.severity === 'error';
            return (
              <div
                key={alert.id}
                role="alert"
                className={`flex items-start gap-gutter-sm p-gutter-md rounded border ${
                  isError
                    ? 'bg-light-error-container dark:bg-dark-error-container border-danger/50 text-light-on-error-container dark:text-dark-on-error-container'
                    : 'bg-light-warning-container dark:bg-dark-warning-container border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container'
                }`}
              >
                {isError ? (
                  <AlertTriangle className="w-5 h-5 shrink-0 text-danger" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-5 h-5 shrink-0 text-warning" aria-hidden="true" />
                )}
                <div className="flex flex-col min-w-0">
                  <span className="font-title text-title-sm">{alert.title}</span>
                  <span className="font-body text-body-sm opacity-90">{alert.description}</span>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* 5 cartes métriques en direct */}
      <section
        aria-label="Métriques système"
        className="grid grid-cols-2 lg:grid-cols-5 gap-gutter-sm lg:gap-gutter-md items-stretch"
      >
        <Card
          title="CPU"
          value={`${formatNumberFr(cpu.pct)} %`}
          sub={`${cpu.cores} cœurs · load ${formatNumberFr(cpu.load1, 2)}`}
          pct={cpu.pct}
          tone={cpuTier}
          statusLabel={cpuTier === 'warning' ? 'Élevé' : 'Normal'}
        />
        <Card
          title="Load 1/5/15"
          value={`${formatNumberFr(cpu.load1, 2)} · ${formatNumberFr(cpu.load5, 2)} · ${formatNumberFr(cpu.load15, 2)}`}
          sub={`${cpu.cores} cœurs logiques`}
          pct={(cpu.load1 / Math.max(1, cpu.cores)) * 100}
          tone={cpu.load1 > cpu.cores ? 'warning' : 'success'}
          statusLabel={cpu.load1 > cpu.cores ? 'Élevé' : 'Normal'}
        />
        <Card
          title="RAM"
          value={`${formatNumberFr(memory.ram_pct)} %`}
          sub={`${formatNumberFr(mbToGb(memory.ram_used_mb))} / ${formatNumberFr(mbToGb(memory.ram_total_mb))} Go`}
          pct={memory.ram_pct}
          tone={ramTier}
          statusLabel={ramTier === 'warning' ? 'Seuil atteint' : 'Normal'}
        />
        <Card
          title="Swap"
          value={`${formatNumberFr(memory.swap_pct)} %`}
          sub={
            memory.swap_total_mb > 0
              ? `${formatNumberFr(mbToGb(memory.swap_used_mb))} / ${formatNumberFr(mbToGb(memory.swap_total_mb))} Go`
              : 'Aucun swap configuré'
          }
          pct={memory.swap_pct}
          tone={swapTier}
          statusLabel={swapTier === 'warning' ? 'Élevé' : 'Normal'}
        />
        <Card
          title="Température"
          value={tempValue !== null ? `${formatNumberFr(tempValue)} °C` : '—'}
          sub={
            temperature.nvme_c !== null
              ? `NVMe ${formatNumberFr(temperature.nvme_c)} °C`
              : 'Capteur NVMe indisponible'
          }
          pct={tempValue !== null ? (tempValue / 100) * 100 : undefined}
          tone={tempTier}
          statusLabel={tempValue === null ? '—' : tempTier === 'warning' ? 'Élevée' : 'Normal'}
          icon={<Thermometer className="w-3.5 h-3.5" aria-hidden="true" />}
        />
      </section>

      {/* 4 cartes de synthèse (API) */}
      <section
        aria-label="Synthèse opérationnelle"
        className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-md items-stretch"
      >
        <button
          type="button"
          onClick={() => onNavigate('backups')}
          className="h-full text-left flex flex-col justify-between gap-gutter-xs p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:border-accent/60 transition-colors duration-state-change"
        >
          <header className="w-full flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Dernière sauvegarde
            </span>
            <span
              className={`inline-flex items-center gap-gutter-xs shrink-0 ${
                lastBackup?.status === 'success' ? 'text-success' : 'text-warning'
              }`}
            >
              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-label text-label-sm">
                {lastBackup ? lastBackup.status_label : 'Aucune'}
              </span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {lastBackup ? formatDateTimeFr(lastBackup.date) : 'Aucune sauvegarde'}
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
              {lastBackup
                ? `${lastBackup.target} · ${lastBackup.size_label} · ${lastBackup.duration}`
                : 'Aucune exécution enregistrée.'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('updates')}
          className={`h-full text-left flex flex-col justify-between gap-gutter-xs p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border transition-colors duration-state-change ${
            updates && updates.count > 0
              ? 'border-warning/50 hover:border-warning'
              : 'border-light-outline dark:border-dark-outline hover:border-accent/60'
          }`}
        >
          <header className="w-full flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Mises à jour
            </span>
            <span
              className={`inline-flex items-center gap-gutter-xs shrink-0 ${
                updates && updates.count > 0 ? 'text-warning' : 'text-success'
              }`}
            >
              <DownloadCloud className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-label text-label-sm">
                {updates === null
                  ? '…'
                  : updates.status !== 'ok'
                    ? 'Indisponible'
                    : updates.count > 0
                      ? 'En attente'
                      : 'À jour'}
              </span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {updates === null
                ? 'Chargement…'
                : updates.status !== 'ok'
                  ? 'Source APT indisponible'
                  : `${updates.count} paquet${updates.count > 1 ? 's' : ''} en attente`}
            </span>
            <span
              className={`font-mono text-mono-sm tabular-nums break-words ${
                updates && updates.status === 'ok' && updates.count > 0
                  ? 'text-warning'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              {updates === null
                ? ' '
                : updates.status !== 'ok'
                  ? updates.warning ?? 'Commande APT impossible.'
                  : `${updates.security_count} sécurité · ${
                      updates.reboot_required ? 'Redémarrage requis' : 'Noyau à jour'
                    }`}
            </span>
          </div>
        </button>

        <div className="h-full flex flex-col justify-between gap-gutter-xs p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline">
          <header className="w-full flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Partitions supervisées
            </span>
            <span
              className={`inline-flex items-center gap-gutter-xs shrink-0 ${
                partitionsOver > 0 ? 'text-warning' : 'text-success'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-label text-label-sm">
                {partitionsOver > 0 ? `${partitionsOver} alerte` : 'Normal'}
              </span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {mountedPartitions.length} volume{mountedPartitions.length > 1 ? 's' : ''} · max{' '}
              {mountedPartitions.length > 0 ? `${formatNumberFr(maxPartitionPct)} %` : '—'}
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Seuil d&apos;alerte : {diskThreshold} %
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('sites')}
          className="h-full text-left flex flex-col justify-between gap-gutter-xs p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:border-accent/60 transition-colors duration-state-change"
        >
          <header className="w-full flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Sites hébergés
            </span>
            <span
              className={`inline-flex items-center gap-gutter-xs shrink-0 ${
                sites === null
                  ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  : sites.status !== 'ok'
                    ? 'text-warning'
                    : sitesItems.length > 0 && sitesOnline < sitesItems.length
                      ? 'text-warning'
                      : 'text-success'
              }`}
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-label text-label-sm">
                {sites === null
                  ? '…'
                  : sites.status !== 'ok'
                    ? 'Indisponible'
                    : sitesItems.length === 0
                      ? 'Non configuré'
                      : sitesOnline === sitesItems.length
                        ? 'En ligne'
                        : 'Incident'}
              </span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {sites === null
                ? 'Chargement…'
                : sites.status !== 'ok'
                  ? 'Sonde indisponible'
                  : sitesItems.length === 0
                    ? 'Aucun site surveillé'
                    : `${sitesItems.length - sitesOnline} hors ligne (${sitesOnline} / ${sitesItems.length})`}
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {sites === null
                ? ' '
                : sites.status !== 'ok'
                  ? sites.warning ?? 'Source indisponible.'
                  : sitesItems.length === 0
                    ? 'Ajoutez des URL dans MONITORED_SITES.'
                    : avgLatency !== null
                      ? `Latence moy. ${formatNumberFr(avgLatency, 0)} ms`
                      : 'Latence indisponible'}
            </span>
          </div>
        </button>
      </section>

      {/* Courbes en direct (ring buffer SSE, ~5 min) */}
      <section aria-label="Tendances en direct" className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        <ChartCard
          title="Charge CPU (direct)"
          subtitle={
            points.length > 0
              ? `Moy. ${formatNumberFr(cpuAvg)} % · Pic ${formatNumberFr(cpuPeak)} % · ${points.length} points`
              : 'En attente de points'
          }
          ariaLabel={`Courbe CPU en direct : ${formatNumberFr(cpuAvg)} % en moyenne`}
          xLabels={xLabels()}
        >
          <line x1="36" y1="16" x2="516" y2="16" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3" />
          <line x1="36" y1="52" x2="516" y2="52" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3" />
          <line x1="36" y1="88" x2="516" y2="88" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3" />
          <line x1="36" y1="124" x2="516" y2="124" stroke="currentColor" className="text-light-outline dark:text-dark-outline" />

          <text x="0" y="20" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">100%</text>
          <text x="6" y="56" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">66%</text>
          <text x="6" y="92" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">33%</text>
          <text x="12" y="128" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">0%</text>

          {cpuCoords.length >= 2 ? (
            <>
              <polygon points={cpuAreaStr} fill="#4C9AFF" fillOpacity="0.14" />
              <polyline points={cpuLineStr} fill="none" stroke="#4C9AFF" strokeWidth="2" strokeLinejoin="round" />
              {hoveredCpuIdx !== null && cpuCoords[hoveredCpuIdx] && (
                <>
                  <line
                    x1={cpuCoords[hoveredCpuIdx].x}
                    y1="16"
                    x2={cpuCoords[hoveredCpuIdx].x}
                    y2="124"
                    stroke="#4C9AFF"
                    strokeDasharray="2 2"
                    strokeOpacity="0.6"
                  />
                  <circle cx={cpuCoords[hoveredCpuIdx].x} cy={cpuCoords[hoveredCpuIdx].y} r="4" fill="#4C9AFF" />
                </>
              )}
              {cpuCoords.map((pt, i) => (
                <rect
                  key={i}
                  x={pt.x - 18}
                  y="10"
                  width="36"
                  height="120"
                  fill="transparent"
                  onMouseEnter={() => setHoveredCpuIdx(i)}
                />
              ))}
            </>
          ) : (
            <EmptyChart text={status === 'error' ? 'Flux interrompu' : 'Collecte des points…'} />
          )}
        </ChartCard>

        <ChartCard
          title="Débit réseau entrant / sortant (direct)"
          subtitle={
            points.length > 0
              ? `RX ${formatNumberFr(rxMb[rxMb.length - 1], 2)} Mo/s · TX ${formatNumberFr(
                  txMb[txMb.length - 1],
                  2
                )} Mo/s · total des interfaces`
              : 'En attente de points'
          }
          ariaLabel="Courbes réseau entrant et sortant en direct"
          xLabels={xLabels()}
        >
          <line x1="44" y1="16" x2="516" y2="16" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3" />
          <line x1="44" y1="52" x2="516" y2="52" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3" />
          <line x1="44" y1="88" x2="516" y2="88" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3" />
          <line x1="44" y1="124" x2="516" y2="124" stroke="currentColor" className="text-light-outline dark:text-dark-outline" />

          <text x="0" y="20" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">
            {netMax} Mo/s
          </text>
          <text x="0" y="56" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">
            {formatNumberFr((netMax * 2) / 3, 1)} Mo/s
          </text>
          <text x="0" y="92" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">
            {formatNumberFr(netMax / 3, 1)} Mo/s
          </text>
          <text x="12" y="128" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">0</text>

          {rxCoords.length >= 2 ? (
            <>
              <polyline points={rxLineStr} fill="none" stroke="#4C9AFF" strokeWidth="2" strokeLinejoin="round" />
              <polyline points={txLineStr} fill="none" stroke="#3FB950" strokeWidth="2" strokeLinejoin="round" />
              {hoveredNetIdx !== null && rxCoords[hoveredNetIdx] && (
                <>
                  <line
                    x1={rxCoords[hoveredNetIdx].x}
                    y1="16"
                    x2={rxCoords[hoveredNetIdx].x}
                    y2="124"
                    stroke="#94A3B8"
                    strokeDasharray="2 2"
                    strokeOpacity="0.6"
                  />
                  <circle cx={rxCoords[hoveredNetIdx].x} cy={rxCoords[hoveredNetIdx].y} r="3.5" fill="#4C9AFF" />
                  <circle cx={txCoords[hoveredNetIdx].x} cy={txCoords[hoveredNetIdx].y} r="3.5" fill="#3FB950" />
                </>
              )}
              {rxCoords.map((pt, i) => (
                <rect
                  key={i}
                  x={pt.x - 18}
                  y="10"
                  width="36"
                  height="120"
                  fill="transparent"
                  onMouseEnter={() => setHoveredNetIdx(i)}
                />
              ))}
            </>
          ) : (
            <EmptyChart text={status === 'error' ? 'Flux interrompu' : 'Collecte des points…'} />
          )}
        </ChartCard>
      </section>

      {/* Disques par partition (métriques en direct) */}
      <section
        aria-label="Disques par partition"
        className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md"
      >
        <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
              Disques par partition
            </h2>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Seuil d&apos;alerte configuré à {diskThreshold} % d&apos;occupation.
            </span>
          </div>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {mountedPartitions.length} volume{mountedPartitions.length > 1 ? 's' : ''} supervisé
            {mountedPartitions.length > 1 ? 's' : ''}
          </span>
        </header>

        {mountedPartitions.length === 0 ? (
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Aucune partition configurée (variable ALLOWED_PARTITIONS).
          </span>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            {mountedPartitions.map((p) => {
              const available = p.used_pct !== null;
              const pct = p.used_pct ?? 0;
              const isOverThreshold = available && pct >= diskThreshold;
              return (
                <div
                  key={p.mount}
                  className={`p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border flex flex-col gap-gutter-sm ${
                    isOverThreshold
                      ? 'border-warning/50'
                      : 'border-light-outline-variant dark:border-dark-outline-variant'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                    <span className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface">
                      {p.mount}
                    </span>
                    {!available ? (
                      <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        <span className="font-label text-label-sm">Indisponible</span>
                      </span>
                    ) : isOverThreshold ? (
                      <span className="inline-flex items-center gap-gutter-xs text-warning">
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="font-label text-label-sm">Alerte &gt; {diskThreshold} %</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-gutter-xs text-success">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="hidden lg:inline font-label text-label-sm">Normal</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline justify-between gap-gutter-xs">
                    <span
                      className={`font-mono text-mono-md tabular-nums ${
                        isOverThreshold
                          ? 'text-warning'
                          : 'text-light-on-surface dark:text-dark-on-surface'
                      }`}
                    >
                      {available ? `${formatNumberFr(pct)} %` : '—'}
                    </span>
                    <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {p.used_bytes !== null && p.total_bytes !== null
                        ? `${formatBytesFr(p.used_bytes)} / ${formatBytesFr(p.total_bytes)}`
                        : '—'}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isOverThreshold ? 'bg-warning' : 'bg-success'}`}
                      style={{ width: `${Math.min(100, pct).toFixed(1)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
