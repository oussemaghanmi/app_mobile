// « Changement par rapport à votre habitude » (#166) : choix des signaux et règle « au plus un signal par semaine ».
import { describe, expect, it } from 'vitest';
import { daysBetween, signalsOf, toHabitChange, weeklyDecision, type HabitRow } from './habit';

const row = (over: Partial<HabitRow> = {}): HabitRow => ({
  variable: 'pain',
  direction: 'higher',
  score: 3.1,
  recent_median: 6,
  reference_median: 3,
  recent_days: 5,
  reference_days: 20,
  is_signal: true,
  ...over,
});

describe('toHabitChange / signalsOf', () => {
  it('convertit une ligne de la base', () => {
    expect(toHabitChange(row())).toEqual({
      variable: 'pain',
      direction: 'higher',
      score: 3.1,
      recentMedian: 6,
      referenceMedian: 3,
      recentDays: 5,
      referenceDays: 20,
    });
  });

  it('ne garde que les vrais signaux, dans l’ordre douleur, selles, humeur, observance', () => {
    const out = signalsOf([
      row({ variable: 'adherence', direction: 'lower' }),
      row({ variable: 'pain', is_signal: false }),
      row({ variable: 'mood', direction: 'lower' }),
      row({ variable: 'stools' }),
    ]);
    expect(out.map((s) => s.variable)).toEqual(['stools', 'mood', 'adherence']);
  });

  it('ignore une variable ou un sens inconnu (jamais afficher ce qu’on ne comprend pas)', () => {
    expect(signalsOf([row({ variable: 'poids' }), row({ direction: 'sideways' })])).toEqual([]);
  });

  it('aucun signal quand la fonction ne renvoie rien (silence)', () => {
    expect(signalsOf([])).toEqual([]);
  });
});

describe('daysBetween', () => {
  it('compte les jours calendaires', () => {
    expect(daysBetween('2026-11-23', '2026-11-30')).toBe(7);
    expect(daysBetween('2026-11-30', '2026-11-30')).toBe(0);
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });
});

describe('weeklyDecision : au plus un signal par semaine', () => {
  const today = '2026-11-30';
  it('jamais montré : on montre', () => {
    expect(weeklyDecision(null, today)).toBe('show');
  });
  it('montré aujourd’hui : on continue à le montrer (rechargement, retour sur l’écran)', () => {
    expect(weeklyDecision('2026-11-30', today)).toBe('show');
  });
  it('montré il y a 1 à 6 jours : caché', () => {
    for (const d of ['2026-11-29', '2026-11-26', '2026-11-24']) expect(weeklyDecision(d, today)).toBe('hide');
  });
  it('montré il y a 7 jours ou plus : on peut le montrer de nouveau', () => {
    expect(weeklyDecision('2026-11-23', today)).toBe('show');
    expect(weeklyDecision('2026-10-01', today)).toBe('show');
  });
  it('date mémorisée dans le futur (horloge reculée) ou illisible : on montre, sans bloquer pour toujours', () => {
    expect(weeklyDecision('2026-12-15', today)).toBe('show');
    expect(weeklyDecision('n’importe quoi', today)).toBe('show');
  });
});
