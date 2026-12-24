import React from 'react';
import { RotateCw } from 'lucide-react';

interface PageHeaderProps {
  title: string;
  description: React.ReactNode;
  /** Résumé court affiché à droite (ex. « 6 conteneurs »). */
  meta?: React.ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Actions propres à l'écran, placées après « Actualiser ». */
  children?: React.ReactNode;
}

/** En-tête commun à tous les écrans : titre, description, résumé, actions. */
export function PageHeader({
  title,
  description,
  meta,
  onRefresh,
  refreshing = false,
  children,
}: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-gutter-md">
      <div className="min-w-0">
        <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
          {title}
        </h1>
        <p className="hidden sm:block font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {description}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-gutter-sm">
        {meta && (
          <span className="font-body text-body-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {meta}
          </span>
        )}
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change disabled:opacity-60 whitespace-nowrap"
          >
            <RotateCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Actualiser</span>
          </button>
        )}
        {children}
      </div>
    </header>
  );
}
