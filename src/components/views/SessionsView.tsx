import { useState } from 'react';
import { LogOut, Monitor, Smartphone } from 'lucide-react';
import { api } from '../../api/client';
import { SessionDto } from '../../api/types';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { errorMessage, useApiData } from '../../hooks/useApiData';
import { formatDateTimeFr } from '../../lib/format';
import { describeUserAgent } from '../../lib/userAgent';
import { FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';
import { PageHeader } from '../PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';

type PendingAction = { type: 'one'; session: SessionDto } | { type: 'others' };

export function SessionsView() {
  const sessions = useApiData(api.getSessions, []);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  useAutoRefresh(sessions.reload, 30_000);

  const list = sessions.data ?? [];
  const current = list.find((item) => item.is_current);
  const otherCount = list.filter((item) => !item.is_current && item.username === current?.username).length;

  const run = async (action: PendingAction) => {
    setBusy(true);
    setFeedback(null);
    try {
      if (action.type === 'one') {
        await api.revokeSession(action.session.id);
        setFeedback({ tone: 'success', message: `Session de ${action.session.username} fermée.` });
      } else {
        const { revoked } = await api.revokeOtherSessions();
        setFeedback({ tone: 'success', message: revoked > 1 ? `${revoked} sessions fermées.` : `${revoked} session fermée.` });
      }
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setBusy(false);
      sessions.reload();
    }
  };

  return (
    <>
      <PageHeader
        title="Sessions actives"
        description="Appareils connectés au tableau de bord. Fermer une session déconnecte l'appareil."
        meta={sessions.data ? `${list.length} session${list.length > 1 ? 's' : ''}` : undefined}
        onRefresh={sessions.reload}
        refreshing={sessions.loading}
      >
        <button
          type="button"
          disabled={busy || otherCount === 0}
          onClick={() => setPending({ type: 'others' })}
          className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded border border-danger/40 text-danger font-label text-label-md hover:bg-light-error-container dark:hover:bg-dark-error-container disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Fermer mes autres sessions</span>
        </button>
      </PageHeader>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      <section className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline">
        {sessions.loading && !sessions.data ? (
          <LoadingState label="Chargement des sessions…" />
        ) : sessions.error ? (
          <ErrorState message={sessions.error} onRetry={sessions.reload} />
        ) : list.length === 0 ? (
          <EmptyState message="Aucune session active." />
        ) : (
          <div className="flex flex-col gap-gutter-sm">
            {list.map((session) => {
              const device = describeUserAgent(session.user_agent);
              const DeviceIcon = device.mobile ? Smartphone : Monitor;
              return (
                <article
                  key={session.id}
                  className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm"
                >
                  <div className="flex items-center gap-gutter-md min-w-0">
                    <DeviceIcon className="w-5 h-5 shrink-0 text-accent" aria-hidden="true" />
                    <div className="flex flex-col gap-gutter-xs min-w-0">
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <span className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface">
                          {session.username}
                        </span>
                        <span
                          className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                          title={session.user_agent ?? undefined}
                        >
                          {device.label}
                        </span>
                        {session.is_current && (
                          <span className="font-label text-label-sm text-success">Cette session</span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-gutter-md gap-y-gutter-xs font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        <span>IP : {session.ip ?? 'inconnue'}</span>
                        <span>Connexion : {formatDateTimeFr(session.created_at)}</span>
                        <span>Expire : {formatDateTimeFr(session.expires_at)}</span>
                      </div>
                    </div>
                  </div>
                  {!session.is_current && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPending({ type: 'one', session })}
                      className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded border border-danger/40 text-danger font-label text-label-sm hover:bg-light-error-container dark:hover:bg-dark-error-container disabled:opacity-40"
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Fermer</span>
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmModal
        open={pending !== null}
        icon={<LogOut className="w-5 h-5 text-danger shrink-0" aria-hidden="true" />}
        title={pending?.type === 'others' ? 'Fermer vos autres sessions ?' : 'Fermer cette session ?'}
        target={
          pending?.type === 'one'
            ? `${pending.session.username} · ${pending.session.ip ?? 'IP inconnue'}`
            : (current?.username ?? '')
        }
        consequence={
          pending?.type === 'others'
            ? `Autres sessions de votre compte à déconnecter : ${otherCount}. Votre session actuelle reste ouverte.`
            : "L'appareil sera déconnecté. Il pourra se reconnecter avec le mot de passe du compte."
        }
        confirmLabel="Fermer"
        tone="danger"
        onConfirm={() => {
          const action = pending;
          setPending(null);
          if (action) void run(action);
        }}
        onClose={() => setPending(null)}
      />
    </>
  );
}
