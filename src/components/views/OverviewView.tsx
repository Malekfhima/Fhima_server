import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronRight,
  DownloadCloud,
  Globe,
  HardDrive,
  Thermometer,
  WifiOff,
} from 'lucide-react';
import { MetricsSnapshot } from '../../api/types';
import { PageHeader } from '../PageHeader';
import { Sparkline } from '../Sparkline';
import { HistoryCharts } from './HistoryCharts';
import { OverviewSummary } from '../../hooks/useOverviewSummary';
import { LivePoint, StreamStatus } from '../../hooks/useMetricsStream';
import {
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
  trend,
}: {
  title: string;
  value: string;
  sub: string;
  pct?: number;
  tone?: Tone;
  statusLabel?: string;
  icon?: React.ReactNode;
  trend?: React.ReactNode;
}) {
  return (
    <article className="h-full flex flex-col gap-gutter-xs lg:gap-gutter-sm p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline">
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
      {trend && <div className="mt-auto pt-gutter-xs">{trend}</div>}
      {pct !== undefined && (
        <div className="mt-auto w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
          <div
            className={`h-full rounded-full ${toneBar(tone)}`}
            style={{ width: `${Math.min(100, Math.max(0, pct)).toFixed(1)}%` }}
          />
        </div>
      )}
    </article>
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
  const diskThreshold = summary.settings?.disk_alert_threshold ?? 85;
  const ramThreshold = summary.settings?.ram_alert_threshold ?? 90;

  const activeAlerts = (summary.alerts ?? []).filter((a) => !a.acknowledged);

  const statusPill = (() => {
    if (status === 'live') {
      return (
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-success-container dark:bg-dark-success-container border border-success/40 text-light-on-success-container dark:text-dark-on-success-container font-label text-label-sm whitespace-nowrap">
          <span className="inline-block w-2 h-2 rounded-full bg-success" aria-hidden="true" />
          <span>En direct</span>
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
        <PageHeader
          title="Vue d'ensemble"
          description={'État du serveur en direct.'}
        >
          {statusPill}
        </PageHeader>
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

  const { cpu, memory, temperature, partitions, uptime_s } = snapshot;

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

  const { rx_bps: rxBps, tx_bps: txBps } = snapshot.network;
  const peakRx = Math.max(rxBps, ...points.map((p) => p.rx_bps));
  const peakTx = Math.max(txBps, ...points.map((p) => p.tx_bps));

  const lastBackup = summary.lastBackup;
  const updates = summary.updates;
  const sites = summary.sites;
  const sitesItems = sites?.items ?? [];
  const sitesOnline = sitesItems.filter((s) => s.status === 'online').length;
  const latencies = sitesItems.map((s) => s.latency_ms).filter((v): v is number => v !== null);
  const avgLatency = latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : null;

  const attention: { key: string; title: string; detail: string; route: RouteId; critical?: boolean }[] =
    activeAlerts.map((alert) => ({
      key: alert.id,
      title: alert.title,
      detail: alert.description,
      route: 'alerts' as const,
      critical: alert.severity === 'error',
    }));
  // L'alerte de sauvegarde couvre déjà ce cas quand elle est active.
  if (lastBackup?.status === 'failed' && !activeAlerts.some((a) => a.code?.startsWith('backup'))) {
    attention.push({
      key: 'backup',
      title: lastBackup.message?.includes('non configuré')
        ? `Sauvegarde non configurée (${lastBackup.target})`
        : `Dernière sauvegarde échouée (${lastBackup.target})`,
      detail: lastBackup.message || formatDateTimeFr(lastBackup.date),
      route: 'backups',
    });
  }
  if (updates?.status === 'ok' && updates.security_count > 0) {
    attention.push({
      key: 'security-updates',
      title: `${updates.security_count} correctif${updates.security_count > 1 ? 's' : ''} de sécurité à installer`,
      detail: 'Voir la liste des paquets concernés.',
      route: 'updates',
    });
  }
  if (updates?.reboot_required) {
    attention.push({
      key: 'reboot',
      title: 'Redémarrage du serveur requis',
      detail: 'Une mise à jour installée attend un redémarrage.',
      route: 'updates',
    });
  }

  return (
    <>
      {/* Titre + état du flux */}
      <PageHeader
        title="Vue d'ensemble"
        description={`État du serveur en direct · en marche depuis ${formatUptimeFr(uptime_s)}`}
      >
        {statusPill}
      </PageHeader>

      {summary.error && (
        <div
          role="status"
          className="p-gutter-sm rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/40 text-light-on-warning-container dark:text-dark-on-warning-container font-body text-body-sm"
        >
          Certaines synthèses n&apos;ont pas pu être chargées : {summary.error}
        </div>
      )}

      {/* Tout ce qui demande une action, au même endroit */}
      {attention.length > 0 ? (
        <section
          aria-label="Points à vérifier"
          className="rounded bg-light-surface-container dark:bg-dark-surface-container border border-warning/50 overflow-hidden"
        >
          <h2 className="px-gutter-md py-gutter-sm font-title text-title-sm border-b border-light-outline dark:border-dark-outline">
            Points à vérifier ({attention.length})
          </h2>
          <ul className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {attention.map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className="w-full flex items-start gap-gutter-sm px-gutter-md py-gutter-sm text-left hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change"
                >
                  <AlertTriangle
                    className={`w-4 h-4 mt-0.5 shrink-0 ${item.critical ? 'text-danger' : 'text-warning'}`}
                    aria-label={item.critical ? 'Critique' : 'Avertissement'}
                  />
                  <span className="flex flex-col min-w-0 flex-1">
                    <span className="font-title text-title-sm">{item.title}</span>
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                      {item.detail}
                    </span>
                  </span>
                  <ChevronRight
                    className="w-4 h-4 mt-0.5 shrink-0 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    aria-hidden="true"
                  />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        summary.alerts !== null &&
        updates !== null &&
        !summary.error && (
          <p className="flex items-center gap-gutter-sm font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-success" aria-hidden="true" />
            Aucun point à vérifier.
          </p>
        )
      )}

      {/* Débit réseau du serveur en direct */}
      <section
        aria-label="Débit réseau"
        className="grid grid-cols-2 gap-gutter-sm lg:gap-gutter-md items-stretch"
      >
        <Card
          title="Download"
          value={`${formatBytesFr(rxBps)}/s`}
          sub={`Reçu · pic récent ${formatBytesFr(peakRx)}/s`}
          trend={<Sparkline values={points.map((p) => p.rx_bps)} className="text-chart-1-light dark:text-chart-1-dark" />}
          tone="success"
          icon={<ArrowDown className="w-4 h-4 text-chart-1-light dark:text-chart-1-dark" aria-hidden="true" />}
        />
        <Card
          title="Upload"
          value={`${formatBytesFr(txBps)}/s`}
          sub={`Envoyé · pic récent ${formatBytesFr(peakTx)}/s`}
          trend={<Sparkline values={points.map((p) => p.tx_bps)} className="text-chart-2-light dark:text-chart-2-dark" />}
          tone="success"
          icon={<ArrowUp className="w-4 h-4 text-chart-2-light dark:text-chart-2-dark" aria-hidden="true" />}
        />
      </section>

      {/* 5 cartes métriques en direct */}
      <section
        aria-label="Métriques système"
        className="grid grid-cols-2 lg:grid-cols-5 gap-gutter-sm lg:gap-gutter-md items-stretch"
      >
        <Card
          title="CPU"
          value={`${formatNumberFr(cpu.pct)} %`}
          sub={`${cpu.cores} cœurs logiques`}
          pct={cpu.pct}
          tone={cpuTier}
          statusLabel={cpuTier === 'warning' ? 'Élevé' : 'Normal'}
        />
        <Card
          title="Charge système"
          value={formatNumberFr(cpu.load1, 2)}
          sub={`5 min ${formatNumberFr(cpu.load5, 2)} · 15 min ${formatNumberFr(cpu.load15, 2)}`}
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
          className="h-full text-left flex flex-col gap-gutter-xs p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:border-accent/60 transition-colors duration-state-change"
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
          className={`h-full text-left flex flex-col gap-gutter-xs p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border transition-colors duration-state-change ${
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
                updates === null || updates.status !== 'ok'
                  ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  : updates.count > 0
                    ? 'text-warning'
                    : 'text-success'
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

        <div className="h-full flex flex-col gap-gutter-xs p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline">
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
          className="h-full text-left flex flex-col gap-gutter-xs p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:border-accent/60 transition-colors duration-state-change"
        >
          <header className="w-full flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Sites hébergés
            </span>
            <span
              className={`inline-flex items-center gap-gutter-xs shrink-0 ${
                sites === null || (sites.status === 'ok' && sitesItems.length === 0)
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

      {/* Tendances : direct, 24 h, 7 j, 30 j */}
      <HistoryCharts livePoints={points} />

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
