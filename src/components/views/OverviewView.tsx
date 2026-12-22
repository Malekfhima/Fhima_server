import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  HardDrive,
  RotateCw,
  ShieldAlert,
  Thermometer,
  Trash2,
  XCircle,
} from 'lucide-react';
import { HOST_INFO, INITIAL_PERIOD_DATA } from '../../data/initialState';
import {
  ActiveAlert,
  FeedbackState,
  PartitionInfo,
  RouteId,
  TimePeriod,
} from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';

interface OverviewViewProps {
  alerts: ActiveAlert[];
  partitions: PartitionInfo[];
  diskAlertThreshold: number;
  pendingUpdatesCount: number;
  rebootRequired: boolean;
  lastBackupDate: string;
  sitesOnlineCount: number;
  sitesTotalCount: number;
  feedback: FeedbackState | null;
  onClearFeedback: () => void;
  onNavigate: (route: RouteId) => void;
  onRestartImmich: () => void;
  onCleanDocker: () => void;
}

const PERIOD_LABELS: { id: TimePeriod; label: string; shortLabel: string }[] = [
  { id: 'direct', label: 'Direct', shortLabel: 'Direct' },
  { id: '24h', label: '24 h', shortLabel: '24 h' },
  { id: '7j', label: '7 jours', shortLabel: '7 j' },
  { id: '30j', label: '30 jours', shortLabel: '30 j' },
];

export function OverviewView({
  alerts,
  partitions,
  diskAlertThreshold,
  pendingUpdatesCount,
  rebootRequired,
  lastBackupDate,
  sitesOnlineCount,
  sitesTotalCount,
  feedback,
  onClearFeedback,
  onNavigate,
  onRestartImmich,
  onCleanDocker,
}: OverviewViewProps) {
  const [period, setPeriod] = useState<TimePeriod>('direct');
  const [restartModalOpen, setRestartModalOpen] = useState(false);
  const [cleanModalOpen, setCleanModalOpen] = useState(false);
  const [hoveredCpuIdx, setHoveredCpuIdx] = useState<number | null>(null);
  const [hoveredNetIdx, setHoveredNetIdx] = useState<number | null>(null);

  const chartData = INITIAL_PERIOD_DATA[period];
  const visiblePartitions = partitions.filter((p) => p.configured);
  const visibleAlerts = alerts.filter((a) => !a.acknowledged);

  // Build SVG coordinate helpers
  const buildCpuCoords = (points: number[]) => {
    const startX = 36;
    const endX = 516;
    const topY = 16;
    const bottomY = 124;
    return points.map((v, i) => {
      const x = startX + (i / (points.length - 1)) * (endX - startX);
      const y = bottomY - (Math.min(100, Math.max(0, v)) / 100) * (bottomY - topY);
      return { x, y, v };
    });
  };

  const buildNetCoords = (points: number[]) => {
    const startX = 44;
    const endX = 516;
    const topY = 16;
    const bottomY = 124;
    const maxVal = 30;
    return points.map((v, i) => {
      const x = startX + (i / (points.length - 1)) * (endX - startX);
      const y = bottomY - (Math.min(maxVal, Math.max(0, v)) / maxVal) * (bottomY - topY);
      return { x, y, v };
    });
  };

  const cpuCoords = buildCpuCoords(chartData.cpuPoints);
  const cpuLineStr = cpuCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const cpuAreaStr = `36,124 ${cpuLineStr} 516,124`;

  const rxCoords = buildNetCoords(chartData.rxPoints);
  const txCoords = buildNetCoords(chartData.txPoints);
  const rxLineStr = rxCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const txLineStr = txCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <>
      {/* Titre + Sélecteur de période */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Vue d&apos;ensemble
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Diagnostic immédiat de l&apos;hôte, des ressources et des services essentiels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <div
            role="group"
            aria-label="Période d'affichage"
            className="inline-flex items-center p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline"
          >
            {PERIOD_LABELS.map((item) => {
              const active = period === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPeriod(item.id)}
                  className={`px-gutter-sm py-gutter-xs rounded font-label text-label-sm transition-colors duration-state-change whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  <span className="sm:hidden">{item.shortLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              );
            })}
          </div>
          <span className="hidden lg:inline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
            Noyau {HOST_INFO.kernel}
          </span>
        </div>
      </div>

      {/* Retour d'action */}
      <FeedbackBanner feedback={feedback} onClose={onClearFeedback} />

      {/* Alertes actives */}
      {visibleAlerts.length > 0 && (
        <section aria-label="Alertes actives" className="flex flex-col gap-gutter-sm">
          {visibleAlerts.map((alert) => {
            const isError = alert.severity === 'error';
            return (
              <div
                key={alert.id}
                role="alert"
                className={`flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-gutter-sm sm:gap-gutter-md p-gutter-md rounded border ${
                  isError
                    ? 'bg-light-error-container dark:bg-dark-error-container border-danger/50 text-light-on-error-container dark:text-dark-on-error-container'
                    : 'bg-light-warning-container dark:bg-dark-warning-container border-warning/50 text-light-on-warning-container dark:text-dark-on-warning-container'
                }`}
              >
                <div className="flex items-center gap-gutter-sm min-w-0">
                  {isError ? (
                    <XCircle className="w-5 h-5 shrink-0 text-danger" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 shrink-0 text-warning" aria-hidden="true" />
                  )}
                  <div className="flex flex-col min-w-0">
                    <span className="font-title text-title-sm">{alert.title}</span>
                    <span className="font-body text-body-sm opacity-90">{alert.description}</span>
                  </div>
                </div>
                {alert.actionLabel && (
                  <div className="flex items-center gap-gutter-sm w-full sm:w-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (alert.actionType === 'restart-immich') setRestartModalOpen(true);
                        else if (alert.actionType === 'clean-docker') setCleanModalOpen(true);
                        else if (alert.actionType === 'view-updates') onNavigate('updates');
                        else if (alert.actionType === 'view-backups') onNavigate('backups');
                      }}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-1.5 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change whitespace-nowrap shrink-0"
                    >
                      {alert.actionType === 'restart-immich' ? (
                        <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{alert.actionLabel}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* 5 Cartes métriques */}
      <section
        aria-label="Métriques système"
        className="grid grid-cols-2 lg:grid-cols-5 gap-gutter-sm lg:gap-gutter-md items-stretch"
      >
        <article className="h-full flex flex-col justify-between gap-gutter-xs lg:gap-gutter-sm p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline">
          <header className="flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              CPU
            </span>
            <span className="inline-flex items-center gap-gutter-xs text-success shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline font-label text-label-sm">Normal</span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">
              28,4 %
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              8 cœurs · 3,4 GHz
            </span>
          </div>
          <div className="hidden lg:block w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
            <div className="h-full bg-success rounded-full" style={{ width: '28.4%' }} />
          </div>
        </article>

        <article className="order-last lg:order-none col-span-2 lg:col-span-1 h-full flex flex-col justify-between gap-gutter-xs lg:gap-gutter-sm p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline">
          <header className="flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Load 1/5/15
            </span>
            <span className="inline-flex items-center gap-gutter-xs text-success shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline font-label text-label-sm">Normal</span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
              0.42 · 0.58 · 0.51
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Seuil alerte : 6.00
            </span>
          </div>
          <div className="hidden lg:block w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
            <div className="h-full bg-accent rounded-full" style={{ width: '9.6%' }} />
          </div>
        </article>

        <article className="h-full flex flex-col justify-between gap-gutter-xs lg:gap-gutter-sm p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline">
          <header className="flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              RAM
            </span>
            <span className="inline-flex items-center gap-gutter-xs text-success shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline font-label text-label-sm">Normal</span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">
              61,9 %
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              19,8 / 32,0 Go
            </span>
          </div>
          <div className="hidden lg:block w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
            <div className="h-full bg-accent rounded-full" style={{ width: '61.9%' }} />
          </div>
        </article>

        <article className="h-full flex flex-col justify-between gap-gutter-xs lg:gap-gutter-sm p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline">
          <header className="flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Swap
            </span>
            <span className="inline-flex items-center gap-gutter-xs text-success shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline font-label text-label-sm">Normal</span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">
              5,0 %
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              0,4 / 8,0 Go
            </span>
          </div>
          <div className="hidden lg:block w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
            <div className="h-full bg-success rounded-full" style={{ width: '5%' }} />
          </div>
        </article>

        <article className="h-full flex flex-col justify-between gap-gutter-xs lg:gap-gutter-sm p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline">
          <header className="flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Temp.
            </span>
            <span className="inline-flex items-center gap-gutter-xs text-success shrink-0">
              <Thermometer className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline font-label text-label-sm">Normal</span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">
              54 °C
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              NVMe 41 °C · Seuil 80 °C
            </span>
          </div>
          <div className="hidden lg:block w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
            <div className="h-full bg-success rounded-full" style={{ width: '67.5%' }} />
          </div>
        </article>
      </section>

      {/* 4 Cartes résumées */}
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
            <span className="inline-flex items-center gap-gutter-xs text-success shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-label text-label-sm">Réussie</span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {lastBackupDate}
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              48,2 Go · Test REST : il y a 6 j
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('updates')}
          className="h-full text-left flex flex-col justify-between gap-gutter-xs p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-warning/50 hover:border-warning transition-colors duration-state-change"
        >
          <header className="w-full flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Mises à jour
            </span>
            <span className="inline-flex items-center gap-gutter-xs text-warning shrink-0">
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-label text-label-sm">Sécurité</span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {pendingUpdatesCount} paquets en attente
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-warning">
              2 sécurité · {rebootRequired ? 'Redémarrage requis' : 'Noyau à jour'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('disks')}
          className="h-full text-left flex flex-col justify-between gap-gutter-xs p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:border-accent/60 transition-colors duration-state-change"
        >
          <header className="w-full flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Santé des disques
            </span>
            <span className="inline-flex items-center gap-gutter-xs text-success shrink-0">
              <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-label text-label-sm">SMART OK</span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
              2 / 2 disques supervisés
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Max 41 °C · Saturation : ~18 j
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('sites')}
          className="h-full text-left flex flex-col justify-between gap-gutter-xs p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:border-accent/60 transition-colors duration-state-change"
        >
          <header className="w-full flex items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Sites hébergés
            </span>
            <span className="inline-flex items-center gap-gutter-xs text-success shrink-0">
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-label text-label-sm">En ligne</span>
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
              0 hors ligne ({sitesOnlineCount} / {sitesTotalCount})
            </span>
            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Latence moy. 38 ms · TLS &gt; 42 j
            </span>
          </div>
        </button>
      </section>

      {/* Graphiques glissants */}
      <section aria-label="Tendances" className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        {/* CPU */}
        <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                <span className="sm:hidden">CPU ({chartData.subtitle})</span>
                <span className="hidden sm:inline">Charge CPU glissante ({chartData.subtitle})</span>
              </h2>
              <span className="hidden sm:inline font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Moy. {chartData.cpuAvg} · Pic {chartData.cpuPeak}
              </span>
            </div>
            <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-sm tabular-nums text-accent">
              {hoveredCpuIdx !== null
                ? `${cpuCoords[hoveredCpuIdx].v.toFixed(1).replace('.', ',')} %`
                : chartData.cpuCurrent}
            </span>
          </header>

          <div className="w-full h-32 lg:h-44">
            <svg
              viewBox="0 0 520 160"
              className="w-full h-full overflow-visible"
              role="img"
              aria-label={`Courbe CPU sur ${chartData.subtitle}`}
              onMouseLeave={() => setHoveredCpuIdx(null)}
            >
              <line x1="36" y1="16" x2="516" y2="16" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3" />
              <line x1="36" y1="52" x2="516" y2="52" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3" />
              <line x1="36" y1="88" x2="516" y2="88" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3" />
              <line x1="36" y1="124" x2="516" y2="124" stroke="currentColor" className="text-light-outline dark:text-dark-outline" />

              <text x="0" y="20" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">100%</text>
              <text x="6" y="56" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">66%</text>
              <text x="6" y="92" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">33%</text>
              <text x="12" y="128" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">0%</text>

              <polygon points={cpuAreaStr} fill="#4C9AFF" fillOpacity="0.14" />
              <polyline points={cpuLineStr} fill="none" stroke="#4C9AFF" strokeWidth="2" strokeLinejoin="round" />

              {hoveredCpuIdx !== null && (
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
                  <circle
                    cx={cpuCoords[hoveredCpuIdx].x}
                    cy={cpuCoords[hoveredCpuIdx].y}
                    r="4"
                    fill="#4C9AFF"
                  />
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

              <text x="36" y="148" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">{chartData.xLabels[0]}</text>
              <text x="256" y="148" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">{chartData.xLabels[1]}</text>
              <text x="476" y="148" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">{chartData.xLabels[2]}</text>
            </svg>
          </div>
        </article>

        {/* Réseau */}
        <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                <span className="sm:hidden">Réseau ({chartData.subtitle})</span>
                <span className="hidden sm:inline">Débit réseau entrant / sortant ({chartData.subtitle})</span>
              </h2>
              <span className="hidden sm:inline font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Interface {HOST_INFO.interfaceName} · {HOST_INFO.interfaceSpeed}
              </span>
            </div>
            <div className="flex items-center gap-gutter-md font-mono text-mono-sm tabular-nums">
              <span className="flex items-center gap-gutter-xs text-light-on-surface dark:text-dark-on-surface">
                <span className="w-2.5 h-2.5 rounded-sm bg-accent inline-block" aria-hidden="true" />
                <span>
                  RX{' '}
                  {hoveredNetIdx !== null
                    ? `${rxCoords[hoveredNetIdx].v.toFixed(1).replace('.', ',')} Mo/s`
                    : chartData.rxCurrent}
                </span>
              </span>
              <span className="flex items-center gap-gutter-xs text-light-on-surface dark:text-dark-on-surface">
                <span className="w-2.5 h-2.5 rounded-sm bg-success inline-block" aria-hidden="true" />
                <span>
                  TX{' '}
                  {hoveredNetIdx !== null
                    ? `${txCoords[hoveredNetIdx].v.toFixed(1).replace('.', ',')} Mo/s`
                    : chartData.txCurrent}
                </span>
              </span>
            </div>
          </header>

          <div className="w-full h-32 lg:h-44">
            <svg
              viewBox="0 0 520 160"
              className="w-full h-full overflow-visible"
              role="img"
              aria-label={`Courbes réseau entrant et sortant sur ${chartData.subtitle}`}
              onMouseLeave={() => setHoveredNetIdx(null)}
            >
              <line x1="44" y1="16" x2="516" y2="16" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3" />
              <line x1="44" y1="52" x2="516" y2="52" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3" />
              <line x1="44" y1="88" x2="516" y2="88" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3" />
              <line x1="44" y1="124" x2="516" y2="124" stroke="currentColor" className="text-light-outline dark:text-dark-outline" />

              <text x="0" y="20" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">30 Mo/s</text>
              <text x="0" y="56" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">20 Mo/s</text>
              <text x="0" y="92" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">10 Mo/s</text>
              <text x="12" y="128" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">0</text>

              <polyline points={rxLineStr} fill="none" stroke="#4C9AFF" strokeWidth="2" strokeLinejoin="round" />
              <polyline points={txLineStr} fill="none" stroke="#3FB950" strokeWidth="2" strokeLinejoin="round" />

              {hoveredNetIdx !== null && (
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

              <text x="44" y="148" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">{chartData.xLabels[0]}</text>
              <text x="260" y="148" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">{chartData.xLabels[1]}</text>
              <text x="476" y="148" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant font-mono" fontSize="11">{chartData.xLabels[2]}</text>
            </svg>
          </div>
        </article>
      </section>

      {/* Disques par partition */}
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
              Seuil d&apos;alerte configuré à {diskAlertThreshold} % d&apos;occupation.
            </span>
          </div>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {visiblePartitions.length} volumes montés
          </span>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
          {visiblePartitions.map((p) => {
            const pct = p.totalGb > 0 ? (p.usedGb / p.totalGb) * 100 : 0;
            const isOverThreshold = pct >= diskAlertThreshold;
            return (
              <div
                key={p.id}
                className={`p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border flex flex-col gap-gutter-sm ${
                  isOverThreshold
                    ? 'border-warning/50'
                    : 'border-light-outline-variant dark:border-dark-outline-variant'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                  <span className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface">
                    {p.label}
                  </span>
                  {isOverThreshold ? (
                    <span className="inline-flex items-center gap-gutter-xs text-warning">
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="font-label text-label-sm">Alerte &gt; {diskAlertThreshold} %</span>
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
                    {pct.toFixed(1).replace('.', ',')} %
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {p.displayUsed} / {p.displayTotal}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
                  <div
                    className={`h-full rounded-full ${isOverThreshold ? 'bg-warning' : 'bg-success'}`}
                    style={{ width: `${Math.min(100, pct).toFixed(1)}%` }}
                  />
                </div>
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {p.device} · {p.fs}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <ConfirmModal
        open={restartModalOpen}
        icon={<RotateCw className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />}
        title="Redémarrer le conteneur ?"
        target="immich-machine-learning"
        consequence="Conséquence : l'indexation des photos et la reconnaissance faciale seront indisponibles pendant environ 5 secondes. Les données sur disque ne sont pas affectées."
        confirmLabel="Confirmer le redémarrage"
        onConfirm={() => {
          setRestartModalOpen(false);
          onRestartImmich();
        }}
        onClose={() => setRestartModalOpen(false)}
      />

      <ConfirmModal
        open={cleanModalOpen}
        icon={<Trash2 className="w-5 h-5 text-warning shrink-0" aria-hidden="true" />}
        title="Nettoyer le cache Docker ?"
        target="docker system prune -af --volumes=false"
        consequence="Conséquence : suppression des images orphelines, conteneurs arrêtés et cache de build inutilisés sur /var/lib/docker (~18,6 Go libérés). Les volumes persistants ne sont pas touchés."
        confirmLabel="Confirmer le nettoyage"
        onConfirm={() => {
          setCleanModalOpen(false);
          onCleanDocker();
        }}
        onClose={() => setCleanModalOpen(false)}
      />
    </>
  );
}
