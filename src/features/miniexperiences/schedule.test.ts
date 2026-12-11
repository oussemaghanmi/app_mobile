// Calendrier d'une mini-expérience (#175) : « A » = avec l'habitude, « B » = sans (migration 0024).
import { describe, expect, it } from 'vitest';
import { addDays, endDateOf, periodsOf, stateOn } from './schedule';
import type { Experiment } from './types';

const exp: Experiment = {
  id: 'e1',
  habit: 'daily_walk',
  outcome: 'pain',
  startDate: '2026-12-01',
  periodDays: 7,
  washoutDays: 1,
  schedule: ['A', 'B', 'B', 'A'],
  status: 'active',
};

describe('addDays / endDateOf', () => {
  it('ajoute des jours calendaires (mois et année compris)', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('dernier jour = début + périodes × durée − 1', () => {
    expect(endDateOf(exp)).toBe('2026-12-28');
  });
});

describe('periodsOf', () => {
  it('une ligne par période, avec ses dates et sa condition', () => {
    expect(periodsOf(exp)).toEqual([
      { index: 0, from: '2026-12-01', to: '2026-12-07', condition: 'with' },
      { index: 1, from: '2026-12-08', to: '2026-12-14', condition: 'without' },
      { index: 2, from: '2026-12-15', to: '2026-12-21', condition: 'without' },
      { index: 3, from: '2026-12-22', to: '2026-12-28', condition: 'with' },
    ]);
  });
});

describe('stateOn', () => {
  it('avant le début', () => {
    expect(stateOn(exp, '2026-11-29')).toEqual({ kind: 'before', start: '2026-12-01' });
  });
  it('premier jour d’une période : transition, non compté', () => {
    expect(stateOn(exp, '2026-12-01')).toEqual({
      kind: 'during',
      condition: 'with',
      dayNumber: 1,
      washout: true,
    });
    expect(stateOn(exp, '2026-12-08')).toEqual({
      kind: 'during',
      condition: 'without',
      dayNumber: 1,
      washout: true,
    });
  });
  it('jours suivants : comptés', () => {
    expect(stateOn(exp, '2026-12-02')).toEqual({
      kind: 'during',
      condition: 'with',
      dayNumber: 2,
      washout: false,
    });
    expect(stateOn(exp, '2026-12-14')).toEqual({
      kind: 'during',
      condition: 'without',
      dayNumber: 7,
      washout: false,
    });
    expect(stateOn(exp, '2026-12-28')).toEqual({
      kind: 'during',
      condition: 'with',
      dayNumber: 7,
      washout: false,
    });
  });
  it('après la fin', () => {
    expect(stateOn(exp, '2026-12-29')).toEqual({ kind: 'after' });
  });
  it('sans jour de transition (washout 0) : tous les jours comptent', () => {
    expect(stateOn({ ...exp, washoutDays: 0 }, '2026-12-01')).toMatchObject({ washout: false });
  });
});
