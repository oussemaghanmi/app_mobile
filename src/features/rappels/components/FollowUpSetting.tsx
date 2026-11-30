import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FOLLOWUP_DELAYS,
  readFollowUpSettings,
  saveFollowUpSettings,
  type FollowUpDelay,
  type FollowUpSettings,
} from '../followups';
import { FOLLOWUPS_CHANGED } from '../hooks';

/**
 * Paramètres → sous « Rappels de médicaments » : « Me redemander si je n'ai pas coché ma prise » (#204). Désactivé par
 * défaut ; gardé sur CE téléphone (les notifications sont locales) ; ne suit pas la personne sur un autre téléphone.
 */
export function FollowUpSetting() {
  const { t } = useTranslation();
  const delayId = useId();
  const [settings, setSettings] = useState<FollowUpSettings>(readFollowUpSettings);

  const change = (next: FollowUpSettings) => {
    setSettings(next);
    saveFollowUpSettings(next);
    window.dispatchEvent(new Event(FOLLOWUPS_CHANGED));
  };

  return (
    <div className="flex flex-col gap-2 border-s-2 border-sage/40 ps-3">
      <label className="flex min-h-11 items-center justify-between gap-3">
        {t('reminders.followUpSetting')}
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0 accent-sage-dark"
          checked={settings.enabled}
          onChange={(e) => change({ ...settings, enabled: e.target.checked })}
        />
      </label>
      {settings.enabled && (
        <>
          <label htmlFor={delayId} className="text-sm">
            {t('reminders.followUpDelay')}
          </label>
          <select
            id={delayId}
            className="input"
            value={settings.delayMinutes}
            onChange={(e) => change({ ...settings, delayMinutes: Number(e.target.value) as FollowUpDelay })}
          >
            {FOLLOWUP_DELAYS.map((d) => (
              <option key={d} value={d}>
                {t('reminders.followUpMinutes', { count: d })}
              </option>
            ))}
          </select>
        </>
      )}
      <p className="text-sm text-ink/70">{t('reminders.followUpNote')}</p>
    </div>
  );
}
