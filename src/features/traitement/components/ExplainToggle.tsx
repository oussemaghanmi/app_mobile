import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { explainEnabled, setExplainEnabled } from '../prefs';

/** Paramètres : consentement à « Mon traitement expliqué » (#201), désactivé par défaut, enregistré sur l'appareil. */
export function ExplainToggle({ patientId }: { patientId: string }) {
  const { t } = useTranslation();
  const [on, setOn] = useState(() => explainEnabled(patientId));
  return (
    <section className="card flex flex-col gap-2" aria-labelledby="explain-toggle-title">
      <h2 id="explain-toggle-title">{t('treatments.toggleTitle')}</h2>
      <label className="flex min-h-11 items-center justify-between gap-3">
        {t('treatments.toggleLabel')}
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0 accent-sage-dark"
          checked={on}
          onChange={(e) => {
            setOn(e.target.checked);
            setExplainEnabled(patientId, e.target.checked);
          }}
        />
      </label>
      <p className="text-sm text-ink/70">{t('treatments.toggleHelp')}</p>
    </section>
  );
}
