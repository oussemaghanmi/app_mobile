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
import { explainDelays, type Explanation } from '../explain';

/**
 * Paramètres → sous « Rappels de médicaments » : « Me redemander si je n'ai pas coché ma prise » (#204) et « Adapter à
 * ma routine » (#205). Désactivés par défaut ; gardés sur CE téléphone (les notifications sont locales).
 */
export function FollowUpSetting({ explain = explainDelays }: { explain?: typeof explainDelays }) {
  const { t } = useTranslation();
  const delayId = useId();
  const whyId = useId();
  const [settings, setSettings] = useState<FollowUpSettings>(readFollowUpSettings);
  const [why, setWhy] = useState<Explanation | 'loading' | 'error' | null>(null);

  const change = (next: FollowUpSettings) => {
    setSettings(next);
    saveFollowUpSettings(next);
    window.dispatchEvent(new Event(FOLLOWUPS_CHANGED));
  };

  const toggleWhy = async () => {
    if (why && why !== 'error') return setWhy(null);
    setWhy('loading');
    setWhy(await explain(settings).catch(() => 'error' as const));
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

          <label className="flex min-h-11 items-center justify-between gap-3">
            <span>
              {t('reminders.adaptiveSetting')}{' '}
              <span className="rounded bg-sage/15 px-1.5 py-0.5 text-xs text-sage-dark">
                {t('reminders.adaptiveLabel')}
              </span>
            </span>
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 accent-sage-dark"
              checked={settings.adaptive === true}
              onChange={(e) => change({ ...settings, adaptive: e.target.checked })}
            />
          </label>
          {settings.adaptive && (
            <>
              <ul className="flex list-disc flex-col gap-1 ps-5 text-sm text-ink/80">
                <li>{t('reminders.adaptiveUses')}</li>
                <li>{t('reminders.adaptiveChanges')}</li>
                <li>{t('reminders.adaptiveLimit')}</li>
              </ul>
              <button
                type="button"
                className="btn"
                aria-expanded={!!why && why !== 'error'}
                aria-controls={whyId}
                onClick={() => void toggleWhy()}
              >
                {t('reminders.adaptiveWhy')}
              </button>
              <div id={whyId} aria-live="polite">
                {why === 'loading' && <p className="text-sm">{t('common.loading')}</p>}
                {why === 'error' && (
                  <p role="alert" className="text-sm text-terracotta-dark">
                    {t('common.error')}
                  </p>
                )}
                {why && typeof why === 'object' && (
                  <div className="flex flex-col gap-2 text-sm">
                    {why.slots.length === 0 && <p>{t('reminders.adaptiveNoData')}</p>}
                    <ul className="flex flex-col gap-1">
                      {why.slots.map((s) => (
                        <li key={s.slot}>
                          <strong>{s.label}</strong> :{' '}
                          {s.adapted
                            ? t('reminders.adaptiveSlot', {
                                median: s.medianMinutes,
                                count: s.samples,
                                delay: s.delayMinutes,
                              })
                            : t('reminders.adaptiveColdStart', { count: s.samples, delay: s.delayMinutes })}
                        </li>
                      ))}
                    </ul>
                    <p>
                      {t('reminders.adaptiveStats', {
                        sent: why.stats.sent,
                        checked: why.stats.checkedWithin30,
                      })}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}
      <p className="text-sm text-ink/70">{t('reminders.followUpNote')}</p>
    </div>
  );
}
