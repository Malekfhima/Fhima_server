// Petits formateurs pour les données en direct (métriques).

export function formatUptimeFr(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 min';
  const totalMinutes = Math.floor(seconds / 60);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days} j ${hours} h ${minutes} min`;
  if (hours > 0) return `${hours} h ${minutes} min`;
  return `${minutes} min`;
}

export function formatNumberFr(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—';
  return value.toFixed(digits).replace('.', ',');
}

export function formatClockFr(tsMs: number): string {
  return new Date(tsMs).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDateTimeFr(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Convertit des octets par seconde en Mo/s. */
export function bpsToMbPerS(bps: number): number {
  return Math.max(0, bps) / 1048576;
}

/** Convertit des Mo en Go pour l'affichage mémoire. */
export function mbToGb(mb: number): number {
  return mb / 1024;
}

/** Convertit des octets en unité lisible (o, Ko, Mo, Go, To). */
export function formatBytesFr(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} o`;
  if (bytes < 1024 * 1024) return `${formatNumberFr(bytes / 1024)} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${formatNumberFr(bytes / (1024 * 1024))} Mo`;
  if (bytes < 1024 * 1024 * 1024 * 1024) return `${formatNumberFr(bytes / (1024 * 1024 * 1024))} Go`;
  return `${formatNumberFr(bytes / (1024 * 1024 * 1024 * 1024))} To`;
}
