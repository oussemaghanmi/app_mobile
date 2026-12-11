import { useTranslation } from 'react-i18next';
import { useFeatureConsent } from '@/features/consentements/hooks';

/**
 * Paramètres : consentement à « Mon traitement expliqué » (#201), désactivé par défaut. Enregistré et daté en base (0034) ;
 * l'Edge Function le vérifie.
 */
export function ExplainToggle({ patientId }: { patientId: string }) {
  const { t } = useTranslation();
  const consent = useFeatureConsent(patientId, 'treatment_explanation');
  return (
    <section className="card flex flex-col gap-2" aria-labelledby="explain-toggle-title">
      <h2 id="explain-toggle-title">{t('treatments.toggleTitle')}</h2>
      <label className="flex min-h-11 items-center justify-between gap-3">
        {t('treatments.toggleLabel')}
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0 accent-sage-dark"
          checked={consent.enabled}
          disabled={!consent.ready && !consent.enabled}
          onChange={(e) => void consent.set(e.target.checked)}
        />
      </label>
      <p className="text-sm text-ink/70">{t('treatments.toggleHelp')}</p>
      {consent.error && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('consent.saveError')}
        </p>
      )}
    </section>
  );
}
