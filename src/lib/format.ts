/** Locale Intl correspondant à la langue de l'app (darija → arabe tunisien). */
export const intlLocale = (lang: string) => (lang === 'tn' ? 'ar-TN' : lang);

/**
 * Heure sur 24 h dans toutes les langues (#154) : la locale `ar` d'Intl utilise sinon le format 12 h (ص/م), et
 * 08:00 du matin et du soir ne se distinguent plus que par une lettre. Les prescriptions sont saisies en 24 h.
 */
export const TIME_24H: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };

/** « 20:05 » quelle que soit la langue (`locale` : locale Intl, voir intlLocale). */
export const formatTime = (iso: string, locale: string) => new Date(iso).toLocaleTimeString(locale, TIME_24H);

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/** « il y a 3 heures », « hier »… dans la langue demandée. */
export function timeAgo(iso: string, lang: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(intlLocale(lang), { numeric: 'auto' });
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return rtf.format(0, 'minute');
}
