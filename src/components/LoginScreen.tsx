import { FormEvent, useRef, useState } from 'react';
import { KeyRound, Lock, Moon, Server, ShieldCheck, Sun, User } from 'lucide-react';
import { ApiError, api } from '../api/client';
import { SessionResponse } from '../api/types';

interface LoginScreenProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  /** Message affiché au-dessus du formulaire (ex. session expirée). */
  notice?: string | null;
  /** TOTP déjà requis lors d'une tentative précédente. */
  initialTotpRequired?: boolean;
  onSuccess: (session: SessionResponse) => void;
}

function isTotpCode(value: string): boolean {
  return /^\d{6}$/.test(value.trim());
}

export function LoginScreen({
  darkMode,
  onToggleTheme,
  notice,
  initialTotpRequired = false,
  onSuccess,
}: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [totpRequired, setTotpRequired] = useState(initialTotpRequired);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);

    if (!username.trim() || !password) {
      setError('Saisissez le nom d’utilisateur et le mot de passe.');
      return;
    }

    const trimmedCode = code.replace(/[\s-]/g, '');
    const payload: { username: string; password: string; totp_code?: string; backup_code?: string } = {
      username: username.trim(),
      password,
    };
    if (trimmedCode) {
      if (isTotpCode(trimmedCode)) payload.totp_code = trimmedCode;
      else payload.backup_code = trimmedCode;
    }

    setSubmitting(true);
    try {
      const session = await api.login(payload);
      onSuccess(session);
    } catch (err) {
      if (err instanceof ApiError) {
        switch (err.code) {
          case 'AUTH_TOTP_REQUIRED':
            setTotpRequired(true);
            setError('Ce compte utilise la double authentification. Saisissez le code à 6 chiffres, ou un code de secours.');
            window.setTimeout(() => codeInputRef.current?.focus(), 0);
            break;
          case 'AUTH_TOTP_INVALID':
            setTotpRequired(true);
            setCode('');
            setError('Code TOTP ou code de secours invalide.');
            window.setTimeout(() => codeInputRef.current?.focus(), 0);
            break;
          case 'AUTH_INVALID_CREDENTIALS':
            setPassword('');
            setError('Nom d’utilisateur ou mot de passe incorrect.');
            window.setTimeout(() => passwordInputRef.current?.focus(), 0);
            break;
          case 'AUTH_LOCKED': {
            const retry = Number(err.details?.retry_after_s ?? 0);
            const wait = Number.isFinite(retry) && retry > 0 ? ` Réessayez dans ${Math.ceil(retry / 60)} min.` : '';
            setError(`Trop de tentatives échouées. Compte temporairement bloqué.${wait}`);
            break;
          }
          case 'NETWORK_ERROR':
            setError('Serveur injoignable. Vérifiez que le backend est démarré.');
            break;
          default:
            setError(err.message || 'Connexion impossible.');
        }
      } else {
        setError('Connexion impossible.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full pl-9 pr-gutter-sm py-2 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus:border-accent';

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-gutter-md p-page-margin-mobile lg:p-page-margin bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      <div className="w-full max-w-sm flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <div className="w-9 h-9 rounded bg-light-primary-container dark:bg-dark-primary-container border border-accent/40 flex items-center justify-center text-accent shrink-0">
              <Server className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">Sentinel</span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                Administration du serveur
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Basculer le thème clair ou sombre"
            className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface shrink-0"
          >
            {darkMode ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
          </button>
        </div>

        <div className="p-gutter-md lg:p-gutter-lg rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
          <div>
            <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">Connexion</h1>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Accès protégé par mot de passe, double authentification et session chiffrée.
            </p>
          </div>

          {notice && (
            <div
              role="status"
              className="p-gutter-sm rounded bg-light-warning-container dark:bg-dark-warning-container border border-warning/40 text-light-on-warning-container dark:text-dark-on-warning-container font-body text-body-sm"
            >
              {notice}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-gutter-sm rounded bg-light-error-container dark:bg-dark-error-container border border-danger/40 text-light-on-error-container dark:text-dark-on-error-container font-body text-body-sm"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-sm" noValidate>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Nom d’utilisateur
              </span>
              <div className="relative">
                <User
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className={inputClass}
                  disabled={submitting}
                  required
                />
              </div>
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Mot de passe
              </span>
              <div className="relative">
                <Lock
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  aria-hidden="true"
                />
                <input
                  ref={passwordInputRef}
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                  disabled={submitting}
                  required
                />
              </div>
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Code TOTP ou code de secours {totpRequired ? '(requis)' : '(si 2FA activée)'}
              </span>
              <div className="relative">
                <KeyRound
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  aria-hidden="true"
                />
                <input
                  ref={codeInputRef}
                  type="text"
                  name="totp"
                  inputMode="text"
                  autoComplete="one-time-code"
                  autoCapitalize="characters"
                  spellCheck={false}
                  placeholder="123456 ou XXXX-XXXX"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className={`${inputClass} font-mono tracking-wider`}
                  disabled={submitting}
                  required={totpRequired}
                />
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                6 chiffres de l’application d’authentification, ou code de secours à usage unique.
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="mt-gutter-xs inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 transition-opacity duration-state-change disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>{submitting ? 'Connexion…' : 'Se connecter'}</span>
            </button>
          </form>
        </div>

        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-center">
          Session sécurisée par cookie HttpOnly, jeton CSRF et limitation des tentatives.
        </p>
      </div>
    </div>
  );
}
