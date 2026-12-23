import { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  MinusCircle,
  Plus,
  Power,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { api } from '../../api/client';
import { UserDto } from '../../api/types';
import { FeedbackState } from '../../types/sentinel';
import { ConfirmModal } from '../ConfirmModal';
import { FeedbackBanner } from '../FeedbackBanner';
import { EmptyState, ErrorState, LoadingState } from '../ResourceState';
import { errorMessage, useApiData } from '../../hooks/useApiData';

interface PendingAction {
  type: 'create' | 'toggle' | 'delete' | 'reset';
  user?: UserDto;
}

export function UsersView() {
  const users = useApiData(api.getUsers, []);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin' | 'readonly'>('readonly');
  const [resetTarget, setResetTarget] = useState<UserDto | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const list = users.data ?? [];

  const run = async (action: PendingAction) => {
    setBusy(true);
    setFeedback(null);
    try {
      if (action.type === 'create') {
        const created = await api.createUser({ username: username.trim(), password, role });
        setFeedback({ tone: 'success', message: `Compte ${created.username} créé (${created.role_label}).` });
        setUsername('');
        setPassword('');
        setRole('readonly');
      } else if (action.type === 'toggle' && action.user) {
        const updated = await api.updateUser(action.user.id, {
          is_active: !action.user.is_active,
        });
        setFeedback({
          tone: 'success',
          message: updated.is_active
            ? `Compte ${updated.username} activé.`
            : `Compte ${updated.username} désactivé. Ses sessions sont révoquées.`,
        });
      } else if (action.type === 'reset' && action.user) {
        await api.resetUserPassword(action.user.id, newPassword);
        setFeedback({
          tone: 'success',
          message: `Mot de passe réinitialisé pour ${action.user.username}. Ses sessions sont révoquées.`,
        });
        setResetTarget(null);
        setNewPassword('');
      } else if (action.type === 'delete' && action.user) {
        await api.deleteUser(action.user.id);
        setFeedback({ tone: 'success', message: `Compte ${action.user.username} supprimé.` });
      }
      users.reload();
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const confirmLabel = (action: PendingAction): string => {
    if (action.type === 'create') return username.trim() || '—';
    if (action.type === 'reset') return action.user?.username ?? '—';
    return action.user?.username ?? '—';
  };

  const modalText = (action: PendingAction): { title: string; consequence: string; confirm: string } => {
    if (action.type === 'create') {
      return {
        title: 'Créer ce compte ?',
        consequence: `Rôle : ${role === 'admin' ? 'Administrateur' : 'Lecture seule'}. Le compte pourra se connecter immédiatement.`,
        confirm: 'Créer le compte',
      };
    }
    if (action.type === 'toggle') {
      return action.user?.is_active
        ? {
            title: `Désactiver ${action.user.username} ?`,
            consequence: 'Le compte ne pourra plus se connecter et ses sessions actives seront révoquées.',
            confirm: 'Désactiver',
          }
        : {
            title: `Activer ${action.user?.username} ?`,
            consequence: 'Le compte pourra de nouveau se connecter.',
            confirm: 'Activer',
          };
    }
    if (action.type === 'reset') {
      return {
        title: `Réinitialiser le mot de passe de ${action.user?.username} ?`,
        consequence: 'Les sessions actives de ce compte seront révoquées. Communiquez le nouveau mot de passe par un canal sûr.',
        confirm: 'Réinitialiser',
      };
    }
    return {
      title: `Supprimer ${action.user?.username} ?`,
      consequence: 'Cette suppression est définitive : compte, sessions et codes de secours sont supprimés.',
      confirm: 'Supprimer',
    };
  };

  const modal = pending ? modalText(pending) : null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Utilisateurs
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Comptes administrateurs et lecture seule. Réservé aux administrateurs.
          </p>
        </div>
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <ShieldCheck className="w-3.5 h-3.5 text-success" aria-hidden="true" />
          <span>Gestion des accès</span>
        </span>
      </div>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <UserPlus className="w-4 h-4 text-accent" aria-hidden="true" />
          <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
            Créer un compte
          </h2>
        </div>
        <form
          className="grid grid-cols-1 md:grid-cols-4 gap-gutter-sm items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (!username.trim() || !password) return;
            setPending({ type: 'create' });
          }}
        >
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Nom d&apos;utilisateur
            </span>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="off"
              pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,63}"
              title="3 à 64 caractères : lettres, chiffres, point, tiret, souligné"
              required
              className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Mot de passe (12 caractères minimum)
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              minLength={12}
              required
              className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Rôle
            </span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as 'admin' | 'readonly')}
              className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
            >
              <option value="readonly">Lecture seule</option>
              <option value="admin">Administrateur</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={busy || !username.trim() || !password}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Créer</span>
          </button>
        </form>
        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Le rôle « Lecture seule » donne accès aux métriques et aux états, sans journaux, fichiers,
          commandes ni actions. Ces limites sont contrôlées par le serveur sur chaque route.
        </p>
      </section>

      {resetTarget && (
        <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <KeyRound className="w-4 h-4 text-accent" aria-hidden="true" />
            <h2 className="font-title text-title-sm">
              Réinitialiser le mot de passe de {resetTarget.username}
            </h2>
          </div>
          <div className="flex flex-wrap items-end gap-gutter-sm">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Nouveau mot de passe (12 caractères minimum)
              </span>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                minLength={12}
                className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
              />
            </label>
            <button
              type="button"
              disabled={busy || newPassword.length < 12}
              onClick={() => setPending({ type: 'reset', user: resetTarget })}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              <span>Réinitialiser</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setResetTarget(null);
                setNewPassword('');
              }}
              className="px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-sm"
            >
              Annuler
            </button>
          </div>
        </section>
      )}

      <section className="rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline overflow-hidden">
        <header className="px-gutter-md py-gutter-sm border-b border-light-outline dark:border-dark-outline flex items-center justify-between gap-gutter-sm">
          <h2 className="font-title text-title-sm">Comptes</h2>
          <button
            type="button"
            onClick={users.reload}
            className="font-label text-label-sm text-accent hover:underline"
          >
            Actualiser
          </button>
        </header>
        <div className="p-gutter-sm lg:p-gutter-md">
          {users.loading && !users.data ? (
            <LoadingState label="Chargement des utilisateurs…" />
          ) : users.error ? (
            <ErrorState message={users.error} onRetry={users.reload} />
          ) : list.length === 0 ? (
            <EmptyState message="Aucun utilisateur." />
          ) : (
            <div className="flex flex-col gap-gutter-sm">
              {list.map((user) => (
                <article
                  key={user.id}
                  className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm"
                >
                  <div className="flex flex-col gap-gutter-xs min-w-0">
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <span className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface">
                        {user.username}
                      </span>
                      <span
                        className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
                          user.role === 'admin'
                            ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                            : 'bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        {user.role_label}
                      </span>
                      {user.is_active ? (
                        <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Actif</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-gutter-xs text-warning font-label text-label-sm">
                          <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Désactivé</span>
                        </span>
                      )}
                      {user.totp_enabled && (
                        <span className="font-mono text-mono-sm text-success">TOTP actif</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-gutter-xs">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPending({ type: 'toggle', user })}
                      className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40"
                    >
                      <Power className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{user.is_active ? 'Désactiver' : 'Activer'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setResetTarget(user);
                        setNewPassword('');
                      }}
                      className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40"
                    >
                      <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Mot de passe</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPending({ type: 'delete', user })}
                      className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded border border-danger/40 text-danger font-label text-label-sm hover:bg-light-error-container dark:hover:bg-dark-error-container disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Supprimer</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <ConfirmModal
        open={pending !== null}
        icon={<ShieldCheck className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />}
        title={modal?.title ?? ''}
        target={pending ? confirmLabel(pending) : ''}
        consequence={modal?.consequence ?? ''}
        confirmLabel={busy ? 'Traitement…' : (modal?.confirm ?? 'Confirmer')}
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
