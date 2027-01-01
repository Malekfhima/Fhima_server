import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  icon: React.ReactNode;
  title: string;
  target: string;
  consequence: string;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmModal({
  open,
  icon,
  title,
  target,
  consequence,
  confirmLabel,
  tone = 'primary',
  onConfirm,
  onClose,
}: ConfirmModalProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab') return;
      const buttons = panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])');
      if (!buttons?.length) return;
      const edge = e.shiftKey ? buttons[0] : buttons[buttons.length - 1];
      if (document.activeElement === edge || !panelRef.current?.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? buttons[buttons.length - 1] : buttons[0]).focus();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  // Le focus entre dans la fenêtre sur « Annuler », puis revient à l'élément d'origine.
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => previous?.focus?.();
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-dark-background/80 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={panelRef} className="w-full max-w-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline p-gutter-lg flex flex-col gap-gutter-md shadow-xl">
        <header className="flex items-start justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            {icon}
            <h2
              id="confirm-modal-title"
              className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-gutter-xs rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex flex-col gap-gutter-sm">
          <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
            Cible : <span className="font-mono text-mono-sm break-all line-clamp-6">{target}</span>
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
            {consequence}
          </p>
        </div>

        <footer className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
          <button
            ref={cancelRef}
            type="button"
            onClick={onClose}
            className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-lg hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change whitespace-nowrap shrink-0"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={
              tone === 'danger'
                ? 'px-gutter-md py-gutter-sm rounded bg-light-error-container dark:bg-dark-error-container border border-danger text-light-on-error-container dark:text-dark-on-error-container font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change whitespace-nowrap shrink-0'
                : 'px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change whitespace-nowrap shrink-0'
            }
          >
            {confirmLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
