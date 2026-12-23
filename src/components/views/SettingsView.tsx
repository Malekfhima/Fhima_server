import { useEffect, useState } from 'react';
import { CheckCircle2, MinusCircle, Save, Send } from 'lucide-react';
import { api } from '../../api/client';
import {
  NotificationChannel,
  NotificationSettingsDto,
  NotificationSettingsUpdate,
  TotpSetupDto,
} from '../../api/types';
import { FeedbackState } from '../../types/sentinel';
import { FeedbackBanner } from '../FeedbackBanner';
import { ErrorState, LoadingState } from '../ResourceState';
import { errorMessage, useApiData } from '../../hooks/useApiData';

interface Draft {
  telegramActive: boolean;
  telegramChatId: string;
  telegramToken: string;
  discordWebhook: string;
  smtpRecipient: string;
  smtpPassword: string;
  diskAlertThreshold: number;
  ramAlertThreshold: number;
  restoreTestMaxDays: number;
  quietStart: string;
  quietEnd: string;
  alwaysNotifyCritical: boolean;
}

function draftFrom(dto: NotificationSettingsDto): Draft {
  return {
    telegramActive: dto.telegram_active,
    telegramChatId: dto.telegram_chat_id,
    telegramToken: '',
    discordWebhook: '',
    smtpRecipient: dto.smtp_recipient,
    smtpPassword: '',
    diskAlertThreshold: dto.disk_alert_threshold,
    ramAlertThreshold: dto.ram_alert_threshold,
    restoreTestMaxDays: dto.restore_test_max_days,
    quietStart: dto.quiet_start,
    quietEnd: dto.quiet_end,
    alwaysNotifyCritical: dto.always_notify_critical,
  };
}

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

const CHANNEL_LABELS: Record<NotificationChannel, string> = {
  telegram: 'Telegram',
  discord: 'Discord',
  email: 'E-mail',
};

function TotpCard({ onFeedback }: { onFeedback: (feedback: FeedbackState | null) => void }) {
  const me = useApiData(api.me, []);
  const [setup, setSetup] = useState<TotpSetupDto | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const enabled = me.data?.totp_enabled ?? false;

  const start = async () => {
    setBusy(true);
    onFeedback(null);
    try {
      const data = await api.setupTotp();
      setSetup(data);
    } catch (err: unknown) {
      onFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    setBusy(true);
    onFeedback(null);
    try {
      await api.confirmTotp(code.trim());
      onFeedback({ tone: 'success', message: 'Double authentification TOTP activée.' });
      setSetup(null);
      setCode('');
      me.reload();
    } catch (err: unknown) {
      onFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <h2 className="font-title text-title-sm">Double authentification (TOTP)</h2>
        {me.data && (
          <span
            className={`inline-flex items-center gap-gutter-xs font-label text-label-sm ${
              enabled ? 'text-success' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
            }`}
          >
            {enabled ? (
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{enabled ? 'Activé' : 'Non activé'}</span>
          </span>
        )}
      </div>
      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
        Activez TOTP pour votre compte. Un code à 6 chiffres sera demandé à chaque connexion.
      </p>
      {me.loading && !me.data ? (
        <LoadingState label="Chargement de l'état TOTP…" />
      ) : me.error && !me.data ? (
        <ErrorState message={me.error} onRetry={me.reload} />
      ) : enabled ? (
        <span className="font-mono text-mono-sm text-success">TOTP actif sur ce compte.</span>
      ) : setup ? (
        <div className="flex flex-col gap-gutter-sm">
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm">Secret à saisir dans l&apos;application</span>
            <code className="font-mono text-mono-sm break-all p-gutter-sm rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant">
              {setup.secret}
            </code>
            <span className="font-mono text-mono-sm break-all text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {setup.secret_uri}
            </span>
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm">Codes de secours (usage unique)</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-xs font-mono text-mono-sm">
              {setup.backup_codes.map((item) => (
                <span
                  key={item}
                  className="px-gutter-xs py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-center"
                >
                  {item}
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-gutter-sm">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm">Code TOTP actuel</span>
              <input
                type="text"
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoComplete="one-time-code"
                className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
              />
            </label>
            <button
              type="button"
              disabled={busy || code.trim().length < 6}
              onClick={() => void confirm()}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <span>{busy ? 'Vérification…' : 'Confirmer TOTP'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSetup(null);
                setCode('');
              }}
              className="px-gutter-sm py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-sm"
            >
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void start()}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span>{busy ? 'Préparation…' : 'Activer TOTP'}</span>
          </button>
        </div>
      )}
    </section>
  );
}

export function SettingsView({ isAdmin = true }: { isAdmin?: boolean }) {
  const settings = useApiData(api.getNotificationSettings, []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<NotificationChannel | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  useEffect(() => {
    if (settings.data) setDraft(draftFrom(settings.data));
  }, [settings.data]);

  const saved = settings.data;

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setFeedback(null);
    const payload: NotificationSettingsUpdate = {
      telegram_active: draft.telegramActive,
      telegram_chat_id: draft.telegramChatId.trim(),
      smtp_recipient: draft.smtpRecipient.trim(),
      disk_alert_threshold: draft.diskAlertThreshold,
      ram_alert_threshold: draft.ramAlertThreshold,
      restore_test_max_days: draft.restoreTestMaxDays,
      quiet_start: draft.quietStart,
      quiet_end: draft.quietEnd,
      always_notify_critical: draft.alwaysNotifyCritical,
    };
    if (draft.telegramToken.trim()) payload.telegram_token = draft.telegramToken.trim();
    if (draft.discordWebhook.trim()) payload.discord_webhook = draft.discordWebhook.trim();
    if (draft.smtpPassword.trim()) payload.smtp_password = draft.smtpPassword.trim();

    try {
      const updated = await api.saveNotificationSettings(payload);
      settings.setData(updated);
      setDraft(draftFrom(updated));
      setFeedback({ tone: 'success', message: 'Paramètres de notification enregistrés.' });
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const test = async (channel: NotificationChannel) => {
    setTesting(channel);
    setFeedback(null);
    try {
      await api.testNotification(channel);
      setFeedback({
        tone: 'success',
        message: `Notification de test ${CHANNEL_LABELS[channel]} envoyée avec la configuration enregistrée.`,
      });
    } catch (err: unknown) {
      setFeedback({ tone: 'error', message: errorMessage(err) });
    } finally {
      setTesting(null);
    }
  };

  const testDisabledReason = (channel: NotificationChannel): string | undefined => {
    if (!isAdmin) return 'Réservé à un administrateur';
    if (!saved) return 'Paramètres non chargés';
    if (channel === 'telegram') {
      if (!saved.telegram_configured) return 'Jeton Telegram non configuré';
      if (!saved.telegram_chat_id) return 'Chat ID Telegram non enregistré';
    }
    if (channel === 'discord' && !saved.discord_configured) return 'Webhook Discord non configuré';
    if (channel === 'email' && !saved.email_configured) return 'E-mail SMTP non configuré';
    if (testing !== null) return 'Test en cours';
    return undefined;
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            <span className="sm:hidden">Notifications</span>
            <span className="hidden sm:inline">Paramètres &gt; Notifications</span>
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Canaux d&apos;alerte (Telegram, Discord, e-mail), seuils de déclenchement et périodes
            de silence.
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            disabled={!draft || saving || !isAdmin}
            title={!isAdmin ? 'Réservé à un administrateur' : undefined}
            onClick={() => void save()}
            className="inline-flex items-center gap-gutter-xs px-gutter-sm sm:px-gutter-md py-gutter-xs sm:py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md lg:text-label-lg hover:opacity-90 whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{saving ? 'Enregistrement…' : 'Enregistrer'}</span>
          </button>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onClose={() => setFeedback(null)} />

      {!isAdmin && (
        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Compte en lecture seule : les réglages sont visibles mais ne peuvent pas être modifiés.
        </p>
      )}

      {settings.loading && !settings.data ? (
        <LoadingState label="Chargement des paramètres…" />
      ) : settings.error && !settings.data ? (
        <ErrorState message={settings.error} onRetry={settings.reload} />
      ) : draft ? (
        <>
          <fieldset disabled={!isAdmin} className="contents">
          {/* Canaux */}
          <section aria-label="Canaux de notification" className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-gutter-xs">
                <span className="font-title text-title-sm">Telegram</span>
                <span
                  className={`inline-flex items-center gap-gutter-xs font-label text-label-sm ${
                    saved?.telegram_configured
                      ? 'text-success'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {saved?.telegram_configured ? (
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{saved?.telegram_configured ? 'Configuré' : 'Non configuré'}</span>
                </span>
              </div>

              <label className="flex items-start gap-gutter-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.telegramActive}
                  onChange={(e) => setDraft({ ...draft, telegramActive: e.target.checked })}
                  className="mt-0.5 rounded border-light-outline dark:border-dark-outline text-accent accent-[#4C9AFF]"
                />
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Activer les notifications Telegram
                </span>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Chat ID
                </span>
                <input
                  type="text"
                  value={draft.telegramChatId}
                  onChange={(e) => setDraft({ ...draft, telegramChatId: e.target.value })}
                  autoComplete="off"
                  className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
                />
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Ouvrez le bot dans Telegram et envoyez /start. Le chat_id est un nombre (négatif
                  pour un groupe, ex. -100…). Enregistrez avant de tester.
                </span>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Nouveau jeton (laisser vide pour conserver)
                </span>
                <input
                  type="password"
                  value={draft.telegramToken}
                  onChange={(e) => setDraft({ ...draft, telegramToken: e.target.value })}
                  autoComplete="new-password"
                  placeholder={saved?.telegram_configured ? '••••••••' : '123456:ABC…'}
                  className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
                />
              </label>

              <button
                type="button"
                disabled={testDisabledReason('telegram') !== undefined}
                title={testDisabledReason('telegram') ?? 'Envoyer une notification de test Telegram'}
                onClick={() => void test('telegram')}
                className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Send className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                <span>{testing === 'telegram' ? 'Envoi…' : 'Tester Telegram'}</span>
              </button>
            </article>

            <article
              className={`p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border flex flex-col gap-gutter-sm ${
                saved?.discord_configured
                  ? 'border-light-outline dark:border-dark-outline'
                  : 'border-dashed border-light-outline dark:border-dark-outline'
              }`}
            >
              <div className="flex items-center justify-between gap-gutter-xs">
                <span className="font-title text-title-sm">Discord</span>
                <span
                  className={`inline-flex items-center gap-gutter-xs font-label text-label-sm ${
                    saved?.discord_configured
                      ? 'text-success'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {saved?.discord_configured ? (
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{saved?.discord_configured ? 'Configuré' : 'Non configuré'}</span>
                </span>
              </div>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Nouveau webhook (laisser vide pour conserver)
                </span>
                <input
                  type="password"
                  value={draft.discordWebhook}
                  onChange={(e) => setDraft({ ...draft, discordWebhook: e.target.value })}
                  autoComplete="new-password"
                  placeholder="https://discord.com/api/webhooks/…"
                  className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
                />
              </label>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Le webhook enregistré n&apos;est jamais renvoyé par l&apos;API.
              </span>

              <button
                type="button"
                disabled={testDisabledReason('discord') !== undefined}
                title={testDisabledReason('discord') ?? 'Envoyer une notification de test Discord'}
                onClick={() => void test('discord')}
                className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Send className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                <span>{testing === 'discord' ? 'Envoi…' : 'Tester Discord'}</span>
              </button>
            </article>

            <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-gutter-xs">
                <span className="font-title text-title-sm">E-mail (SMTP)</span>
                <span
                  className={`inline-flex items-center gap-gutter-xs font-label text-label-sm ${
                    saved?.email_configured
                      ? 'text-success'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {saved?.email_configured ? (
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{saved?.email_configured ? 'Configuré' : 'Non configuré'}</span>
                </span>
              </div>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Destinataire
                </span>
                <input
                  type="email"
                  value={draft.smtpRecipient}
                  onChange={(e) => setDraft({ ...draft, smtpRecipient: e.target.value })}
                  autoComplete="off"
                  className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Nouveau mot de passe SMTP (laisser vide pour conserver)
                </span>
                <input
                  type="password"
                  value={draft.smtpPassword}
                  onChange={(e) => setDraft({ ...draft, smtpPassword: e.target.value })}
                  autoComplete="new-password"
                  className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
                />
              </label>

              <button
                type="button"
                disabled={testDisabledReason('email') !== undefined}
                title={testDisabledReason('email') ?? 'Envoyer une notification de test E-mail'}
                onClick={() => void test('email')}
                className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-label text-label-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Send className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                <span>{testing === 'email' ? 'Envoi…' : 'Tester E-mail'}</span>
              </button>
            </article>
          </section>

          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Les tests utilisent la configuration enregistrée. Enregistrez les modifications avant de
            tester un nouveau réglage.
          </p>

          {/* Seuils & périodes de silence */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
            <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-sm">Seuils d&apos;alerte</h2>
              <div className="flex flex-col gap-gutter-sm">
                <label className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-body text-body-md">Occupation partition disque</span>
                  <div className="flex items-center gap-gutter-xs font-mono text-mono-sm">
                    <input
                      type="number"
                      min={50}
                      max={99}
                      value={draft.diskAlertThreshold}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          diskAlertThreshold: clampInt(e.target.value, 50, 99, draft.diskAlertThreshold),
                        })
                      }
                      className="w-20 px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-right tabular-nums focus:border-accent focus:outline-none"
                    />
                    <span>%</span>
                  </div>
                </label>

                <label className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-body text-body-md">Utilisation mémoire RAM</span>
                  <div className="flex items-center gap-gutter-xs font-mono text-mono-sm">
                    <input
                      type="number"
                      min={50}
                      max={99}
                      value={draft.ramAlertThreshold}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          ramAlertThreshold: clampInt(e.target.value, 50, 99, draft.ramAlertThreshold),
                        })
                      }
                      className="w-20 px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-right tabular-nums focus:border-accent focus:outline-none"
                    />
                    <span>%</span>
                  </div>
                </label>

                <label className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-body text-body-md">Ancienneté test restauration</span>
                  <div className="flex items-center gap-gutter-xs font-mono text-mono-sm">
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={draft.restoreTestMaxDays}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          restoreTestMaxDays: clampInt(e.target.value, 1, 365, draft.restoreTestMaxDays),
                        })
                      }
                      className="w-20 px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline text-right tabular-nums focus:border-accent focus:outline-none"
                    />
                    <span>jours</span>
                  </div>
                </label>
              </div>
            </section>

            <section className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-sm">Périodes de silence</h2>
              <div className="flex flex-col gap-gutter-sm">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <span className="font-body text-body-md">Plage nocturne (alertes non critiques)</span>
                  <div className="flex items-center gap-gutter-xs font-mono text-mono-sm">
                    <input
                      type="time"
                      value={draft.quietStart}
                      onChange={(e) => setDraft({ ...draft, quietStart: e.target.value })}
                      aria-label="Début de la plage de silence"
                      className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline focus:border-accent focus:outline-none"
                    />
                    <span>à</span>
                    <input
                      type="time"
                      value={draft.quietEnd}
                      onChange={(e) => setDraft({ ...draft, quietEnd: e.target.value })}
                      aria-label="Fin de la plage de silence"
                      className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-gutter-sm pt-gutter-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.alwaysNotifyCritical}
                    onChange={(e) =>
                      setDraft({ ...draft, alwaysNotifyCritical: e.target.checked })
                    }
                    className="mt-0.5 rounded border-light-outline dark:border-dark-outline text-accent accent-[#4C9AFF]"
                  />
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Toujours notifier immédiatement les alertes critiques pendant la plage de
                    silence.
                  </span>
                </label>
              </div>
            </section>
          </div>
          </fieldset>
          <TotpCard onFeedback={setFeedback} />
        </>
      ) : null}
    </>
  );
}
