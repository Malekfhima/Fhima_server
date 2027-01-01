import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client';
import { MetricsHistoryPoint, MetricsHistoryRange } from '../../api/types';
import { LivePoint } from '../../hooks/useMetricsStream';
import { useApiData } from '../../hooks/useApiData';
import { formatClockFr, formatDateTimeFr, formatNumberFr } from '../../lib/format';
import { ErrorState, LoadingState } from '../ResourceState';

type RangeSelection = 'direct' | MetricsHistoryRange;

interface HistoryData {
  range: RangeSelection;
  cpu: MetricsHistoryPoint[];
  ram: MetricsHistoryPoint[];
  rx: MetricsHistoryPoint[];
  tx: MetricsHistoryPoint[];
}

interface Series {
  label: string;
  /** Classe de couleur : définit currentColor pour le trait et la légende. */
  colorClass: string;
  points: { t: number; v: number }[];
}

const RANGE_OPTIONS: { id: RangeSelection; label: string }[] = [
  { id: 'direct', label: 'Direct' },
  { id: '24h', label: '24 h' },
  { id: '7d', label: '7 j' },
  { id: '30d', label: '30 j' },
];

const MAX_POINTS = 240;
const CHART_HEIGHT = 200;
const MARGIN = { top: 12, right: 12, bottom: 26, left: 68 };

function directSeries(points: LivePoint[]): HistoryData {
  const toPoint = (t: number, avg: number): MetricsHistoryPoint => ({
    ts: new Date(t).toISOString(),
    avg,
    min: avg,
    max: avg,
    count: 1,
  });
  return {
    range: 'direct',
    cpu: points.map((p) => toPoint(p.t, p.cpu_pct)),
    ram: points.map((p) => toPoint(p.t, p.ram_pct)),
    rx: points.map((p) => toPoint(p.t, p.rx_bps)),
    tx: points.map((p) => toPoint(p.t, p.tx_bps)),
  };
}

/** Regroupe les points par moyenne : aucun intervalle n'est ignoré. */
function toSeriesPoints(
  points: MetricsHistoryPoint[],
  convert: (value: number) => number = (value) => value
): { t: number; v: number }[] {
  const size = Math.max(1, Math.ceil(points.length / MAX_POINTS));
  const result: { t: number; v: number }[] = [];
  for (let i = 0; i < points.length; i += size) {
    const group = points.slice(i, i + size);
    result.push({
      t: new Date(group[0].ts).getTime(),
      v: convert(group.reduce((sum, p) => sum + p.avg, 0) / group.length),
    });
  }
  return result.filter((p) => Number.isFinite(p.t));
}

/** Coupe la courbe quand des mesures manquent, au lieu de relier les deux bords. */
function splitGaps(points: { t: number; v: number }[]): { t: number; v: number }[][] {
  if (points.length < 3) return [points];
  const steps = points.slice(1).map((p, i) => p.t - points[i].t).sort((a, b) => a - b);
  const limit = steps[Math.floor(steps.length / 2)] * 4;
  const segments: { t: number; v: number }[][] = [[points[0]]];
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].t - points[i - 1].t > limit) segments.push([]);
    segments[segments.length - 1].push(points[i]);
  }
  return segments;
}

function axisLabel(t: number, range: RangeSelection): string {
  if (range === 'direct') return formatClockFr(t);
  const date = new Date(t);
  if (range === '24h') return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
}

function niceMax(value: number): number {
  if (value <= 0.1) return 0.1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((candidate) => value <= candidate * power) ?? 10;
  return step * power;
}

function TimeChart({
  title,
  subtitle,
  series,
  unit,
  digits,
  fixedMax,
  range,
  className = '',
}: {
  title: string;
  subtitle: string;
  series: Series[];
  unit: string;
  digits: number;
  fixedMax?: number;
  range: RangeSelection;
  className?: string;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);

  // Largeur réelle en pixels : le texte des axes garde sa taille sur tous les écrans.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const base = series[0].points;
  const hasData = base.length >= 2;
  const max = fixedMax ?? niceMax(Math.max(0, ...series.flatMap((s) => s.points.map((p) => p.v))));
  const right = Math.max(MARGIN.left + 1, width - MARGIN.right);
  const bottom = CHART_HEIGHT - MARGIN.bottom;
  const start = hasData ? base[0].t : 0;
  const span = hasData ? Math.max(1, base[base.length - 1].t - start) : 1;
  const x = (t: number) => MARGIN.left + ((t - start) / span) * (right - MARGIN.left);
  const y = (v: number) =>
    bottom - (Math.min(max, Math.max(0, v)) / max) * (bottom - MARGIN.top);
  const value = (v: number) => `${formatNumberFr(v, digits)} ${unit}`;

  const active = hovered !== null && hovered < base.length ? base[hovered] : null;

  const pick = (event: React.PointerEvent<SVGSVGElement>) => {
    const t =
      start +
      ((event.clientX - event.currentTarget.getBoundingClientRect().left - MARGIN.left) /
        (right - MARGIN.left)) *
        span;
    let nearest = 0;
    base.forEach((p, i) => {
      if (Math.abs(p.t - t) < Math.abs(base[nearest].t - t)) nearest = i;
    });
    setHovered(nearest);
  };

  const move = (event: React.KeyboardEvent<SVGSVGElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = event.key === 'ArrowLeft' ? -1 : 1;
    setHovered((prev) =>
      Math.min(base.length - 1, Math.max(0, (prev ?? base.length - 1) + delta))
    );
  };

  return (
    <article
      className={`min-w-0 p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm ${className}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
        <div>
          <h3 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">{title}</h3>
          <span className="font-body text-body-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {subtitle}
          </span>
        </div>
        {series.length > 1 && (
          <div className="flex flex-wrap gap-gutter-md font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {series.map((item) => (
              <span key={item.label} className="inline-flex items-center gap-gutter-xs">
                <span className={`inline-block w-3 h-0.5 bg-current ${item.colorClass}`} aria-hidden="true" />
                {item.label}
              </span>
            ))}
          </div>
        )}
      </header>

      <div ref={frameRef} className="relative w-full" style={{ height: CHART_HEIGHT }}>
        {!hasData ? (
          <div className="h-full flex items-center justify-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {range === 'direct' ? 'Collecte des premiers points…' : 'Aucune donnée sur cette période'}
          </div>
        ) : (
          width > 0 && (
            <svg
              width={width}
              height={CHART_HEIGHT}
              role="img"
              aria-label={`${title} : ${subtitle}`}
              tabIndex={0}
              onPointerMove={pick}
              onPointerDown={pick}
              onPointerLeave={() => setHovered(null)}
              onBlur={() => setHovered(null)}
              onKeyDown={move}
              className="block"
            >
              {[0, 0.5, 1].map((ratio) => (
                <g key={ratio}>
                  <line
                    x1={MARGIN.left}
                    x2={right}
                    y1={y(max * ratio)}
                    y2={y(max * ratio)}
                    stroke="currentColor"
                    className="text-light-outline-variant dark:text-dark-outline"
                  />
                  <text
                    x={MARGIN.left - 8}
                    y={y(max * ratio) + 4}
                    textAnchor="end"
                    fontSize="11"
                    className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant tabular-nums"
                  >
                    {formatNumberFr(max * ratio, max * ratio === 0 || max >= 10 ? 0 : max >= 1 ? 1 : 2)}
                    {ratio === 1 ? ` ${unit}` : ''}
                  </text>
                </g>
              ))}
              {(
                [
                  [0, 'start'],
                  [0.5, 'middle'],
                  [1, 'end'],
                ] as const
              ).map(([ratio, anchor]) => (
                <text
                  key={ratio}
                  x={MARGIN.left + ratio * (right - MARGIN.left)}
                  y={CHART_HEIGHT - 6}
                  textAnchor={anchor}
                  fontSize="11"
                  className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant tabular-nums"
                >
                  {axisLabel(start + ratio * span, range)}
                </text>
              ))}
              {series.map((item) => (
                <g key={item.label} className={item.colorClass}>
                  {splitGaps(item.points).map((segment) => {
                    const line = segment.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
                    return (
                      <React.Fragment key={segment[0].t}>
                        {series.length === 1 && segment.length > 1 && (
                          <polygon
                            points={`${x(segment[0].t).toFixed(1)},${bottom} ${line} ${x(segment[segment.length - 1].t).toFixed(1)},${bottom}`}
                            fill="currentColor"
                            fillOpacity="0.1"
                          />
                        )}
                        <polyline
                          points={line}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                        />
                      </React.Fragment>
                    );
                  })}
                </g>
              ))}
              {active && (
                <g>
                  <line
                    x1={x(active.t)}
                    x2={x(active.t)}
                    y1={MARGIN.top}
                    y2={bottom}
                    stroke="currentColor"
                    className="text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  />
                  {series.map((item) => {
                    const point = hovered !== null ? item.points[hovered] : undefined;
                    return point ? (
                      <circle
                        key={item.label}
                        cx={x(point.t)}
                        cy={y(point.v)}
                        r="4"
                        fill="currentColor"
                        strokeWidth="2"
                        className={`${item.colorClass} stroke-light-surface-container dark:stroke-dark-surface-container`}
                      />
                    ) : null;
                  })}
                </g>
              )}
            </svg>
          )
        )}
        {active && hovered !== null && (
          <div
            className="pointer-events-none absolute top-1 z-10 px-gutter-sm py-gutter-xs rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-highest border border-light-outline dark:border-dark-outline shadow-lg font-body text-body-sm whitespace-nowrap"
            style={
              x(active.t) > width / 2 ? { right: width - x(active.t) + 10 } : { left: x(active.t) + 10 }
            }
          >
            <div className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {range === 'direct' ? formatClockFr(active.t) : formatDateTimeFr(new Date(active.t).toISOString())}
            </div>
            {series.map((item) => {
              const point = item.points[hovered];
              return point ? (
                <div key={item.label} className="flex items-center gap-gutter-xs">
                  <span className={`inline-block w-3 h-0.5 bg-current ${item.colorClass}`} aria-hidden="true" />
                  <strong className="font-semibold tabular-nums">{value(point.v)}</strong>
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">{item.label}</span>
                </div>
              ) : null;
            })}
          </div>
        )}
      </div>

      {hasData && (
        <details className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <summary className="cursor-pointer w-fit hover:text-light-on-surface dark:hover:text-dark-on-surface">
            Voir les valeurs
          </summary>
          <div className="mt-gutter-sm max-h-48 overflow-auto">
            <table className="w-full text-left tabular-nums">
              <thead>
                <tr>
                  <th className="py-1 font-label text-label-sm">Heure</th>
                  {series.map((item) => (
                    <th key={item.label} className="py-1 font-label text-label-sm text-right">{item.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {base.map((p, i) => (
                  <tr key={p.t} className="border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <td className="py-1">
                      {range === 'direct' ? formatClockFr(p.t) : formatDateTimeFr(new Date(p.t).toISOString())}
                    </td>
                    {series.map((item) => (
                      <td key={item.label} className="py-1 text-right">
                        {item.points[i] ? value(item.points[i].v) : '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </article>
  );
}

function summarize(points: { v: number }[], digits: number, unit: string): string {
  if (points.length === 0) return 'Aucune donnée';
  const values = points.map((p) => p.v);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  return `Moyenne ${formatNumberFr(avg, digits)} ${unit} · maximum ${formatNumberFr(Math.max(...values), digits)} ${unit}`;
}

const BLUE = 'text-chart-1-light dark:text-chart-1-dark';
const ORANGE = 'text-chart-2-light dark:text-chart-2-dark';

export function HistoryCharts({ livePoints }: { livePoints: LivePoint[] }) {
  const [range, setRange] = useState<RangeSelection>('direct');

  const history = useApiData<HistoryData>(
    () =>
      Promise.all([
        api.getMetricsHistory(range as MetricsHistoryRange, 'cpu_pct'),
        api.getMetricsHistory(range as MetricsHistoryRange, 'ram_pct'),
        api.getMetricsHistory(range as MetricsHistoryRange, 'net_rx_bps'),
        api.getMetricsHistory(range as MetricsHistoryRange, 'net_tx_bps'),
      ]).then(([cpu, ram, rx, tx]) => ({ range, cpu, ram, rx, tx })),
    [range],
    range !== 'direct'
  );

  // Pendant un chargement, l'ancienne période reste affichée avec ses propres libellés.
  const data = useMemo<HistoryData | null>(
    () => (range === 'direct' ? directSeries(livePoints) : history.data),
    [range, livePoints, history.data]
  );
  const stale = range !== 'direct' && data !== null && data.range !== range;

  const cpu = useMemo(() => toSeriesPoints(data?.cpu ?? []), [data]);
  const ram = useMemo(() => toSeriesPoints(data?.ram ?? []), [data]);
  // Unité choisie selon le débit : en Mo/s, un faible trafic resterait à « 0,00 ».
  const peak = Math.max(0, ...[...(data?.rx ?? []), ...(data?.tx ?? [])].map((p) => p.avg));
  const netUnit = peak >= 1048576 ? 'Mo/s' : 'Ko/s';
  const toNetUnit = (bps: number) => Math.max(0, bps) / (netUnit === 'Mo/s' ? 1048576 : 1024);
  const rx = useMemo(() => toSeriesPoints(data?.rx ?? [], toNetUnit), [data, netUnit]);
  const tx = useMemo(() => toSeriesPoints(data?.tx ?? [], toNetUnit), [data, netUnit]);

  return (
    <section aria-label="Historique des métriques" className="flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
          Historique CPU, RAM et réseau
        </h2>
        <div
          role="group"
          aria-label="Période de l'historique"
          className="inline-flex p-gutter-xs gap-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline"
        >
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={range === option.id}
              onClick={() => setRange(option.id)}
              className={`px-gutter-sm py-1 rounded-sm font-label text-label-sm transition-colors duration-state-change ${
                range === option.id
                  ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {range !== 'direct' && history.error ? (
        <ErrorState message={history.error} onRetry={history.reload} />
      ) : !data ? (
        <LoadingState label="Chargement de l'historique…" />
      ) : (
        <div className={`grid grid-cols-1 lg:grid-cols-2 gap-gutter-md transition-opacity ${stale ? 'opacity-50' : ''}`}>
          <TimeChart
            title="Processeur"
            subtitle={summarize(cpu, 1, '%')}
            series={[{ label: 'CPU', colorClass: BLUE, points: cpu }]}
            unit="%"
            digits={1}
            fixedMax={100}
            range={data.range}
          />
          <TimeChart
            title="Mémoire vive"
            subtitle={summarize(ram, 1, '%')}
            series={[{ label: 'RAM', colorClass: BLUE, points: ram }]}
            unit="%"
            digits={1}
            fixedMax={100}
            range={data.range}
          />
          <TimeChart
            title="Réseau"
            subtitle="Trafic du serveur avec l'extérieur"
            series={[
              { label: 'Download', colorClass: BLUE, points: rx },
              { label: 'Upload', colorClass: ORANGE, points: tx },
            ]}
            unit={netUnit}
            digits={netUnit === 'Mo/s' ? 2 : 1}
            range={data.range}
            className="lg:col-span-2"
          />
        </div>
      )}
    </section>
  );
}
