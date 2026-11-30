import { describe, expect, it } from 'vitest';
import { CHECKIN_NOTIFICATION_ID } from '@/features/verification/notifications';
import { SOS_NOTIFICATION_ID } from '@/features/sos/notifications';
import {
  followUpId,
  isFollowUpId,
  isReservedId,
  MAX_FOLLOWUP_ATTEMPTS,
  nextFollowUp,
  planNotifications,
  reminderId,
  type PendingIntake,
} from './followups';

const at = (h: number, m = 0, day = 1) => new Date(2026, 11, day, h, m, 0, 0);
const intake = (id: string, when: Date): PendingIntake => ({
  intakeId: id,
  at: when,
  medication: 'MedA',
  dosage: '1 cp',
});
const on = { enabled: true, delayMinutes: 60 } as const;
const off = { enabled: false, delayMinutes: 60 } as const;

describe('identifiants (#204)', () => {
  it('rappels, suivis et notifications réservées ne se chevauchent jamais', () => {
    const ids = Array.from(
      { length: 2000 },
      (_, i) => `${i.toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`,
    );
    for (const id of ids) {
      expect(reminderId(id)).toBeGreaterThan(0);
      expect(isFollowUpId(reminderId(id))).toBe(false);
      expect(isReservedId(reminderId(id))).toBe(false);
      expect(isFollowUpId(followUpId(id))).toBe(true);
      expect(isReservedId(followUpId(id))).toBe(false);
      expect(followUpId(id)).toBeLessThan(2 ** 31);
    }
    expect(isReservedId(CHECKIN_NOTIFICATION_ID)).toBe(true);
    expect(isReservedId(SOS_NOTIFICATION_ID)).toBe(true);
    expect(isReservedId(2_000_000_101)).toBe(true);
    expect(isReservedId(2_000_000_103)).toBe(true);
  });
  it('stables pour une même prise', () => {
    expect(followUpId('abc')).toBe(followUpId('abc'));
    expect(reminderId('abc')).not.toBe(reminderId('abd'));
  });
});

describe('planNotifications (#204)', () => {
  const now = at(7);

  it('désactivé : seulement le rappel à l’heure prescrite (inchangé)', () => {
    const plan = planNotifications([intake('a', at(8))], off, { now });
    expect(plan).toEqual([expect.objectContaining({ kind: 'reminder', at: at(8), id: reminderId('a') })]);
  });

  it('activé : suivi à heure prescrite + délai, en plus du rappel', () => {
    const plan = planNotifications([intake('a', at(8))], on, { now });
    expect(plan.map((p) => [p.kind, p.at.getHours(), p.at.getMinutes()])).toEqual([
      ['reminder', 8, 0],
      ['followup', 9, 0],
    ]);
    expect(plan[1]).toMatchObject({ id: followUpId('a'), attempt: 1 });
  });

  it('prise déjà passée : le suivi reste s’il est encore à venir', () => {
    const plan = planNotifications([intake('a', at(6, 30))], on, { now });
    expect(plan.map((p) => p.kind)).toEqual(['followup']);
    expect(planNotifications([intake('a', at(5))], on, { now })).toEqual([]);
  });

  it('plage de silence : le suivi est supprimé, le rappel principal reste', () => {
    const plan = planNotifications([intake('soir', at(21, 30))], on, {
      now,
      quiet: { start: 22 * 60, end: 7 * 60 },
    });
    expect(plan.map((p) => p.kind)).toEqual(['reminder']);
  });

  it('budget iOS : 5 prises par jour pendant 7 jours → jamais plus que le budget, ordre par date', () => {
    const intakes: PendingIntake[] = [];
    for (let d = 1; d <= 7; d++)
      for (const h of [8, 11, 14, 17, 20]) intakes.push(intake(`${d}-${h}`, at(h, 0, d)));
    const plan = planNotifications(intakes, on, { now, budget: 62 });
    expect(plan).toHaveLength(62);
    for (let k = 1; k < plan.length; k++) expect(plan[k].at >= plan[k - 1].at).toBe(true);
    // les notifications gardées sont exactement les 62 plus proches
    const all = planNotifications(intakes, on, { now });
    expect(all).toHaveLength(70);
    expect(plan).toEqual(all.slice(0, 62));
  });

  it('budget : à heure égale, le rappel principal passe avant le suivi', () => {
    // suivi de « a » (8:00 + 60) et rappel de « b » à 9:00 : budget 2 → rappel de a, puis rappel de b
    const plan = planNotifications([intake('a', at(8)), intake('b', at(9))], on, { now, budget: 2 });
    expect(plan.map((p) => `${p.kind}:${p.intakeId}`)).toEqual(['reminder:a', 'reminder:b']);
  });
});

describe('nextFollowUp (« Pas encore »)', () => {
  const now = at(9);
  it('un seul nouveau suivi, après le même délai', () => {
    const next = nextFollowUp({ intakeId: 'a', attempt: 1, medication: 'MedA', dosage: '1 cp' }, on, { now });
    expect(next).toMatchObject({ id: followUpId('a'), attempt: 2, at: at(10) });
  });
  it('puis plus rien', () => {
    expect(
      nextFollowUp({ intakeId: 'a', attempt: MAX_FOLLOWUP_ATTEMPTS, medication: 'MedA', dosage: '' }, on, {
        now,
      }),
    ).toBeNull();
  });
  it('rien dans la plage de silence, rien si désactivé', () => {
    const late = at(21, 30);
    expect(
      nextFollowUp({ intakeId: 'a', attempt: 1, medication: '', dosage: '' }, on, {
        now: late,
        quiet: { start: 22 * 60, end: 7 * 60 },
      }),
    ).toBeNull();
    expect(nextFollowUp({ intakeId: 'a', attempt: 1, medication: '', dosage: '' }, off, { now })).toBeNull();
  });
});
