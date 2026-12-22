import { useEffect, useState } from 'react';
import { CheckCircle2, HelpCircle, MinusCircle, Save, Send } from 'lucide-react';
import { FeedbackState, NotificationSettings } from '../../types/sentinel';
import { FeedbackBanner } from '../FeedbackBanner';

interface SettingsViewProps {
  settings: NotificationSettings;
  feedback: FeedbackState | null;
  onClearFeedback: () => void;
  onSaveSettings: (next: NotificationSettings) => void;
  onTestNotification: (chatId: string) => void;
}

export function SettingsView({
  settings,
  feedback,
  onClearFeedback,
  onSaveSettings,
  onTestNotification,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<NotificationSettings>(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const discordConfigured = draft.discordWebhook.trim().length > 0;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            <span className="sm:hidden">Notifications</span>
            <span className="hidden sm:inline">Paramètres &gt; Notifications</span>
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Canaux d&apos;alerte (Telegram, Discord, e-mail), seuils de déclenchement et périodes de silence.
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => onTestNotification(draft.telegramChatId)}
            className="inline-flex items-center gap-gutter-xs px-gutter-sm sm:px-gutter-md py-gutter-xs sm:py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-md lg:text-label-lg hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high whitespace-nowrap"
          >
            <Send className="w-4 h-4 text-accent" aria-hidden="true" />
            <span className="sm:hidden">Tester</span>
            <span className="hidden sm:inline">Tester l&apos;envoi</span>
          </button>
          <button
            type="button"
            onClick={() => onSaveSettings(draft)}
            className="inline-flex items-center gap-gutter-xs px-gutter-sm sm:px-gutter-md py-gutter-xs sm:py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md lg:text-label-lg hover:opacity-90 whitespace-nowrap"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>Enregistrer</span>
          </button>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onClose={onClearFeedback} />

      {/* Canaux */}
      <section aria-label="Canaux de notification" className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-xs">
            <span className="font-title text-title-sm">Telegram</span>
            <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Actif</span>
            </span>
          </div>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Chat ID
            </span>
            <input
              type="text"
              value={draft.telegramChatId}
              onChange={(e) => setDraft({ ...draft, telegramChatId: e.target.value })}
              className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
            />
          </label>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Dernier envoi : {draft.telegramLastSent}
          </span>
        </article>

        <article
          className={`p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border flex flex-col gap-gutter-sm ${
            discordConfigured
              ? 'border-light-outline dark:border-dark-outline'
              : 'border-dashed border-light-outline dark:border-dark-outline'
          }`}
        >
          <div className="flex items-center justify-between gap-gutter-xs">
            <span className="font-title text-title-sm">Discord</span>
            {discordConfigured ? (
              <span className="inline-flex items-center gap-gutter-xs text-success font-label text-label-sm">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Prêt</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Non configuré</span>
              </span>
            )}
          </div>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              URL Webhook
            </span>
            <input
              type="url"
              value={draft.discordWebhook}
              onChange={(e) => setDraft({ ...draft, discordWebhook: e.target.value })}
              placeholder="https://discord.com/api/webhooks/..."
              className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
            />
          </label>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {discordConfigured
              ? 'Webhook saisi (enregistrer pour activer).'
              : 'Aucun webhook enregistré.'}
          </span>
        </article>

        <article className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-xs">
            <span className="font-title text-title-sm">E-mail (SMTP)</span>
            <span className="inline-flex items-center gap-gutter-xs text-warning font-label text-label-sm">
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Donnée indisponible</span>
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
              className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline font-mono text-mono-sm focus:border-accent focus:outline-none"
            />
          </label>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Statut file Postfix indisponible.
          </span>
        </article>
      </section>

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
                      diskAlertThreshold: Math.max(50, Math.min(99, Number(e.target.value) || 85)),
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
                      ramAlertThreshold: Math.max(50, Math.min(99, Number(e.target.value) || 90)),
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
                  min={7}
                  max={180}
                  value={draft.restoreTestMaxDays}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      restoreTestMaxDays: Math.max(7, Math.min(180, Number(e.target.value) || 30)),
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
                  className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline focus:border-accent focus:outline-none"
                />
                <span>à</span>
                <input
                  type="time"
                  value={draft.quietEnd}
                  onChange={(e) => setDraft({ ...draft, quietEnd: e.target.value })}
                  className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-start gap-gutter-sm pt-gutter-xs cursor-pointer">
              <input
                type="checkbox"
                checked={draft.alwaysNotifyCritical}
                onChange={(e) => setDraft({ ...draft, alwaysNotifyCritical: e.target.checked })}
                className="mt-0.5 rounded border-light-outline dark:border-dark-outline text-accent accent-[#4C9AFF]"
              />
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Toujours notifier immédiatement pour les pannes critiques (service arrêté, SSH,
                disque &gt; 95 %).
              </span>
            </label>
          </div>
        </section>
      </div>
    </>
  );
}
