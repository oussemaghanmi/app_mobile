import { useTranslation } from 'react-i18next';
import { useFeatureConsent } from '@/features/consentements/hooks';

/**
 * Paramètres : consentement à « Dites votre journée » (#197), désactivé par défaut, révocable. Enregistré et daté en base
 * (0034) ; les Edge Functions le vérifient.
 */
export function VoiceToggle({ patientId }: { patientId: string }) {
  const { t } = useTranslation();
  const consent = useFeatureConsent(patientId, 'day_extraction');
  return (
    <section className="card flex flex-col gap-2" aria-labelledby="voice-toggle-title">
      <h2 id="voice-toggle-title">{t('voice.toggleTitle')}</h2>
      <label className="flex min-h-11 items-center justify-between gap-3">
        {t('voice.toggleLabel')}
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0 accent-sage-dark"
          checked={consent.enabled}
          disabled={!consent.ready && !consent.enabled}
          onChange={(e) => void consent.set(e.target.checked)}
        />
      </label>
      <p className="text-sm text-ink/70">{t('voice.toggleHelp')}</p>
      {consent.error && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('consent.saveError')}
        </p>
      )}
    </section>
  );
}
