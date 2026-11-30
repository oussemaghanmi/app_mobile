import { useTranslation } from 'react-i18next';
import { intlLocale } from '@/lib/format';
import type { Treatment } from './types';

/** Formats communs aux deux écrans : valeurs telles qu'enregistrées, jamais recalculées. */
export function useTreatmentFormat() {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n.language);
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'Africa/Tunis' });
  const date = (iso: string) => day.format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso));
  const period = (x: Treatment) =>
    x.endDate
      ? t('treatments.range', { start: date(x.startDate), end: date(x.endDate) })
      : t('treatments.from', { start: date(x.startDate) });
  const times = (x: Treatment) => x.timesOfDay.map((h) => h.slice(0, 5)).join(' · ');
  return { date, period, times };
}
