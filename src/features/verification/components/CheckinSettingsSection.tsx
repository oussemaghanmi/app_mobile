import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as api from '../api';
import {
  cancelCheckinNotification,
  checkinNotificationsSupported,
  scheduleCheckinNotification,
} from '../notifications';

const DELAYS = [15, 30, 60] as const;

/** Paramètres « Allez-vous bien ? » (#120, ADR-0016) : désactivée par défaut, heure choisie, délai, plage de silence. */
export function CheckinSettingsSection({ patientId }: { patientId: string }) {
  const { t } = useTranslation();
  const ids = { time: useId(), delay: useId(), qs: useId(), qe: useId() };
  const [enabled, setEnabled] = useState(false);
  const [checkTime, setCheckTime] = useState('');
  const [delay, setDelay] = useState<number>(30);
  const [quietStart, setQuietStart] = useState('');
  const [quietEnd, setQuietEnd] = useState('');
  const [msg, setMsg] = useState<
    'saved' | 'savedWeb' | 'needTime' | 'needBoth' | 'error' | 'notifDenied' | null
  >(null);

  useEffect(() => {
    void api
      .getCheckinSettings()
      .then((s) => {
        if (!s) return;
        setEnabled(s.enabled);
        setCheckTime(s.check_time?.slice(0, 5) ?? '');
        setDelay(s.response_minutes);
        setQuietStart(s.quiet_start?.slice(0, 5) ?? '');
        setQuietEnd(s.quiet_end?.slice(0, 5) ?? '');
      })
      .catch(() => setMsg('error'));
  }, []);

  const save = async () => {
    if (enabled && !checkTime) return setMsg('needTime');
    if (!quietStart !== !quietEnd) return setMsg('needBoth');
    try {
      await api.saveCheckinSettings(patientId, {
        enabled,
        check_time: checkTime || null,
        response_minutes: delay,
        quiet_start: quietStart || null,
        quiet_end: quietEnd || null,
      });
      if (enabled && !checkinNotificationsSupported()) {
        setMsg('savedWeb');
      } else if (enabled) {
        const scheduled = await scheduleCheckinNotification(
          { checkTime, quietStart, quietEnd },
          {
            title: t('checkin.title'),
            body: t('checkin.question'),
            ok: t('checkin.ok'),
            help: t('checkin.help'),
          },
        ).catch(() => false);
        setMsg(scheduled ? 'saved' : 'notifDenied');
      } else {
        await cancelCheckinNotification().catch(() => undefined);
        setMsg('saved');
      }
    } catch {
      setMsg('error');
    }
  };

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="checkin-settings-title">
      <h2 id="checkin-settings-title">{t('checkin.settingsTitle')}</h2>
      <p className="text-sm text-ink/80">{t('checkin.settingsText')}</p>
      <label className="flex min-h-11 items-center justify-between">
        {t('checkin.enable')}
        <input
          type="checkbox"
          className="h-5 w-5 accent-sage-dark"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
      </label>
      <label htmlFor={ids.time} className="text-sm">
        {t('checkin.time')}
      </label>
      <input
        id={ids.time}
        type="time"
        className="input"
        value={checkTime}
        onChange={(e) => setCheckTime(e.target.value)}
      />
      <label htmlFor={ids.delay} className="text-sm">
        {t('checkin.delay')}
      </label>
      <select
        id={ids.delay}
        className="input"
        value={delay}
        onChange={(e) => setDelay(Number(e.target.value))}
      >
        {DELAYS.map((d) => (
          <option key={d} value={d}>
            {t('checkin.minutes', { count: d })}
          </option>
        ))}
      </select>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm">{t('checkin.quiet')}</legend>
        <div className="grid grid-cols-2 gap-2">
          <label htmlFor={ids.qs} className="text-sm">
            {t('checkin.quietStart')}
            <input
              id={ids.qs}
              type="time"
              className="input"
              value={quietStart}
              onChange={(e) => setQuietStart(e.target.value)}
            />
          </label>
          <label htmlFor={ids.qe} className="text-sm">
            {t('checkin.quietEnd')}
            <input
              id={ids.qe}
              type="time"
              className="input"
              value={quietEnd}
              onChange={(e) => setQuietEnd(e.target.value)}
            />
          </label>
        </div>
      </fieldset>
      <p role="note" className="text-sm text-ink/80">
        {t('checkin.limit')} {t('checkin.iphoneSilent')}
      </p>
      <button className="btn" onClick={() => void save()}>
        {t('settings.save')}
      </button>
      {(msg === 'saved' || msg === 'savedWeb') && (
        <p role="status" className="text-sm text-sage-dark">
          {t(`checkin.${msg}`)}
        </p>
      )}
      {msg && msg !== 'saved' && msg !== 'savedWeb' && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t(`checkin.${msg}`)}
        </p>
      )}
    </section>
  );
}
