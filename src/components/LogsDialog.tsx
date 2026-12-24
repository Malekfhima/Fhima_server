import { useEffect, useRef } from 'react';
import { RotateCw, X } from 'lucide-react';
import { LogsDto } from '../api/types';
import { EmptyState, ErrorState, LoadingState } from './ResourceState';

interface LogsDialogProps {
  name: string;
  loading: boolean;
  error: string | null;
  data: LogsDto | null;
  onReload: () => void;
  onClose: () => void;
}

/** Journaux d'un conteneur ou d'un service, dans une fenêtre au-dessus de la liste. */
export function LogsDialog({ name, loading, error, data, onReload, onClose }: LogsDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const outputRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  // Les lignes les plus récentes sont en bas.
  useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [data]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Journaux de ${name}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-dark-background/80"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[85vh] rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline p-gutter-md flex flex-col gap-gutter-md shadow-xl">
        <header className="flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col min-w-0">
            <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate">
              Journaux · <span className="font-mono">{name}</span>
            </h2>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              100 dernières lignes
            </span>
          </div>
          <div className="flex items-center gap-gutter-xs shrink-0">
            <button
              type="button"
              onClick={onReload}
              disabled={loading}
              className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1.5 rounded border border-light-outline dark:border-dark-outline font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-60"
            >
              <RotateCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Actualiser</span>
            </button>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Fermer les journaux"
              className="p-1.5 rounded border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>
        {loading && !data ? (
          <LoadingState label="Chargement des journaux…" />
        ) : error ? (
          <ErrorState message={error} onRetry={onReload} />
        ) : data && data.lines.length > 0 ? (
          <pre
            ref={outputRef}
            tabIndex={0}
            className="min-h-0 overflow-auto p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-sm leading-5 whitespace-pre-wrap break-words text-light-on-surface dark:text-dark-on-surface"
          >
            {data.lines.join('\n')}
          </pre>
        ) : (
          <EmptyState message="Aucune ligne de journal." />
        )}
      </div>
    </div>
  );
}
