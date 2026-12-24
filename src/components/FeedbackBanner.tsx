import { useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { FeedbackState } from '../types/sentinel';

interface FeedbackBannerProps {
  feedback: FeedbackState | null;
  onClose: () => void;
}

export function FeedbackBanner({ feedback, onClose }: FeedbackBannerProps) {
  // Les succès et informations se ferment seuls ; les erreurs restent jusqu'à lecture.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!feedback || feedback.tone === 'error' || feedback.tone === 'warning') return undefined;
    const timer = window.setTimeout(() => closeRef.current(), 6000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  if (!feedback) return null;

  const toneClasses: Record<FeedbackState['tone'], string> = {
    success:
      'bg-light-success-container dark:bg-dark-success-container border-success/40 text-light-on-success-container dark:text-dark-on-success-container',
    info:
      'bg-light-primary-container dark:bg-dark-primary-container border-accent/40 text-light-on-primary-container dark:text-dark-on-primary-container',
    warning:
      'bg-light-warning-container dark:bg-dark-warning-container border-warning/40 text-light-on-warning-container dark:text-dark-on-warning-container',
    error:
      'bg-light-error-container dark:bg-dark-error-container border-danger/40 text-light-on-error-container dark:text-dark-on-error-container',
  };

  const Icon =
    feedback.tone === 'success'
      ? CheckCircle2
      : feedback.tone === 'warning'
        ? AlertTriangle
        : feedback.tone === 'error'
          ? XCircle
          : Info;

  const iconColor =
    feedback.tone === 'success'
      ? 'text-success'
      : feedback.tone === 'warning'
        ? 'text-warning'
        : feedback.tone === 'error'
          ? 'text-danger'
          : 'text-accent';

  return (
    <div
      role={feedback.tone === 'error' ? 'alert' : 'status'}
      className={`fixed z-40 right-gutter-md left-gutter-md sm:left-auto sm:w-[420px] bottom-20 lg:bottom-gutter-lg max-h-[50vh] overflow-y-auto shadow-xl flex items-center justify-between gap-gutter-md p-gutter-md rounded border ${toneClasses[feedback.tone]}`}
    >
      <div className="flex items-center gap-gutter-sm min-w-0">
        <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} aria-hidden="true" />
        <span className="font-body text-body-md break-words">{feedback.message}</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fermer la notification"
        className="p-gutter-xs rounded hover:bg-black/5 dark:hover:bg-white/10 transition-colors duration-state-change shrink-0"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
