import { formatTime, intlLocale, timeAgo } from './format';

describe('format', () => {
  const now = new Date('2026-11-13T12:00:00Z').getTime();
  it('formate un temps relatif', () => {
    expect(timeAgo('2026-11-13T09:00:00Z', 'fr', now)).toBe('il y a 3 heures');
    expect(timeAgo('2026-11-12T12:00:00Z', 'en', now)).toBe('yesterday');
    expect(timeAgo('2026-11-13T11:59:50Z', 'fr', now)).toBe('cette minute-ci');
  });
  it('mappe la darija sur ar-TN', () => {
    expect(intlLocale('tn')).toBe('ar-TN');
    expect(intlLocale('fr')).toBe('fr');
  });

  // #154 : 08:00 et 20:00 ne doivent pas se confondre (pas de ص/م, AM/PM) ; heure locale du test.
  it.each(['fr', 'en', 'ar', 'ar-TN'])('%s : heure sur 24 h, sans indicateur matin/soir', (locale) => {
    const evening = formatTime(new Date(2026, 10, 13, 20, 5).toISOString(), locale);
    const morning = formatTime(new Date(2026, 10, 13, 8, 5).toISOString(), locale);
    const afterMidnight = formatTime(new Date(2026, 10, 13, 0, 30).toISOString(), locale);
    expect(evening).toMatch(/20.05/);
    expect(morning).toMatch(/08.05/);
    expect(afterMidnight).toMatch(/00.30/);
    expect(evening).not.toBe(morning);
    for (const text of [evening, morning]) expect(text).not.toMatch(/[صم]|AM|PM/i);
  });
});
