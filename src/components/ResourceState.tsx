import { AlertTriangle, Inbox, RotateCw } from 'lucide-react';

export function LoadingState({ label = 'Chargement…' }: { label?: string }) {
  return (
    <div
      role="status"
      className="p-gutter-lg rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex items-center gap-gutter-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
    >
      <div
        className="w-4 h-4 rounded-full border-2 border-accent border-t-transparent animate-spin shrink-0"
        aria-hidden="true"
      />
      <span className="font-body text-body-md">{label}</span>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="p-gutter-md rounded bg-light-error-container dark:bg-dark-error-container border border-danger/50 text-light-on-error-container dark:text-dark-on-error-container flex flex-wrap items-center justify-between gap-gutter-md"
    >
      <div className="flex items-start gap-gutter-sm min-w-0">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-danger" aria-hidden="true" />
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <span className="font-title text-title-sm">Impossible de charger les données</span>
          <span className="font-body text-body-sm break-words">{message}</span>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high whitespace-nowrap"
        >
          <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Réessayer</span>
        </button>
      )}
    </div>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div className="p-gutter-lg rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex items-center gap-gutter-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
      <Inbox className="w-5 h-5 shrink-0" aria-hidden="true" />
      <span className="font-body text-body-md">{message}</span>
    </div>
  );
}
