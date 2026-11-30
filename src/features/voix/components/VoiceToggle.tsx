import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setVoiceEnabled, voiceEnabled } from '../prefs';

/** Paramètres : consentement à « Dites votre journée » (#197), désactivé par défaut, révocable, enregistré sur l'appareil. */
export function VoiceToggle({ patientId }: { patientId: string }) {
  const { t } = useTranslation();
  const [on, setOn] = useState(() => voiceEnabled(patientId));
  return (
    <section className="card flex flex-col gap-2" aria-labelledby="voice-toggle-title">
      <h2 id="voice-toggle-title">{t('voice.toggleTitle')}</h2>
      <label className="flex min-h-11 items-center justify-between gap-3">
        {t('voice.toggleLabel')}
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0 accent-sage-dark"
          checked={on}
          onChange={(e) => {
            setOn(e.target.checked);
            setVoiceEnabled(patientId, e.target.checked);
          }}
        />
      </label>
      <p className="text-sm text-ink/70">{t('voice.toggleHelp')}</p>
    </section>
  );
}
