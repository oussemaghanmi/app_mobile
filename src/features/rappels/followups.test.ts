import { describe, expect, it } from 'vitest';
import { CHECKIN_NOTIFICATION_ID } from '@/features/verification/notifications';
import { SOS_NOTIFICATION_ID } from '@/features/sos/notifications';
import {
  eveningId,
  followUpId,
  isEveningId,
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

// ---------- Rappel du soir : « s'il est 21 h et que rien n'est coché » ----------
describe('rappel du soir (planNotifications)', () => {
  const EVENING = 21 * 60;
  const settings = { enabled: false, delayMinutes: 60, evening: true, eveningMinute: EVENING } as const;
  const now = at(7);

  it('une notification par jour qui a au moins une prise en attente avant l’heure du soir', () => {
    const plan = planNotifications(
      [intake('a', at(8)), intake('b', at(20)), intake('c', at(8, 0, 2))],
      settings,
      { now },
    );
    const evening = plan.filter((p) => p.kind === 'evening');
    expect(evening.map((p) => [p.at.getDate(), p.at.getHours(), p.at.getMinutes()])).toEqual([
      [1, 21, 0],
      [2, 21, 0],
    ]);
    expect(evening.every((p) => p.intakeId === '' && p.medication === '' && p.dosage === '')).toBe(true);
  });

  it('désactivé (défaut) : aucune notification du soir', () => {
    expect(
      planNotifications([intake('a', at(8))], { ...settings, evening: false }, { now }).some(
        (p) => p.kind === 'evening',
      ),
    ).toBe(false);
    expect(
      planNotifications([intake('a', at(8))], { enabled: false, delayMinutes: 60 }, { now }).some(
        (p) => p.kind === 'evening',
      ),
    ).toBe(false);
  });

  it('indépendant des suivis : actif même si « Me redemander » est éteint', () => {
    const plan = planNotifications([intake('a', at(8))], settings, { now });
    expect(plan.map((p) => p.kind)).toEqual(['reminder', 'evening']);
  });

  it('aucune prise en attente ce jour-là (tout est coché) : pas de notification ce jour-là', () => {
    expect(
      planNotifications([intake('c', at(8, 0, 2))], settings, { now })
        .filter((p) => p.kind === 'evening')
        .map((p) => p.at.getDate()),
    ).toEqual([2]);
    expect(planNotifications([], settings, { now }).some((p) => p.kind === 'evening')).toBe(false);
  });

  it('une prise prévue APRÈS l’heure du soir ne déclenche pas le rappel du soir', () => {
    expect(
      planNotifications([intake('late', at(22))], settings, { now }).some((p) => p.kind === 'evening'),
    ).toBe(false);
    expect(
      planNotifications([intake('edge', at(21))], settings, { now }).some((p) => p.kind === 'evening'),
    ).toBe(true);
  });

  it('une prise passée encore en attente aujourd’hui compte tant que l’heure du soir est à venir', () => {
    const plan = planNotifications([intake('morning', at(8))], settings, { now: at(15) });
    expect(plan.filter((p) => p.kind === 'evening').map((p) => p.at.getHours())).toEqual([21]);
  });

  it('heure du soir déjà passée aujourd’hui : rien pour aujourd’hui, mais demain oui', () => {
    const plan = planNotifications([intake('a', at(8)), intake('b', at(8, 0, 2))], settings, { now: at(22) });
    expect(plan.filter((p) => p.kind === 'evening').map((p) => p.at.getDate())).toEqual([2]);
  });

  it('identifiants réservés, stables par jour, sans collision avec rappels, suivis, « Allez-vous bien ? », SOS, zones', () => {
    const days = [0, 1, 2, 3, 13].map(eveningId);
    expect(new Set(days).size).toBe(days.length);
    for (const id of days) {
      expect(isEveningId(id)).toBe(true);
      expect(isReservedId(id)).toBe(true);
      expect(isFollowUpId(id)).toBe(false);
      expect([CHECKIN_NOTIFICATION_ID, SOS_NOTIFICATION_ID, 2_000_000_101, 2_000_000_103]).not.toContain(id);
      expect(id).toBeLessThan(2 ** 31);
    }
    expect(isEveningId(reminderId('x'))).toBe(false);
    expect(isEveningId(followUpId('x'))).toBe(false);
    expect(isEveningId(CHECKIN_NOTIFICATION_ID)).toBe(false);
    expect(isEveningId(SOS_NOTIFICATION_ID)).toBe(false);
    expect(isEveningId(2_000_000_103)).toBe(false);
  });

  it('budget iOS : le rappel du soir est un candidat comme les autres, gardé par ordre chronologique', () => {
    const plan = planNotifications([intake('a', at(8)), intake('b', at(9, 0, 2))], settings, {
      now,
      budget: 2,
    });
    expect(plan.map((p) => p.kind)).toEqual(['reminder', 'evening']);
  });

  it('à heure égale : rappel principal, puis rappel du soir, puis suivi', () => {
    const s = { enabled: true, delayMinutes: 60, evening: true, eveningMinute: 9 * 60 } as const;
    const plan = planNotifications([intake('a', at(9)), intake('b', at(8))], s, { now });
    const at9 = plan.filter((p) => p.at.getHours() === 9 && p.at.getMinutes() === 0).map((p) => p.kind);
    expect(at9).toEqual(['reminder', 'evening', 'followup']);
  });

  it('plage de silence : le rappel du soir n’est pas supprimé (la personne a choisi cette heure)', () => {
    const plan = planNotifications([intake('a', at(8))], settings, {
      now,
      quiet: { start: 20 * 60, end: 8 * 60 },
    });
    expect(plan.some((p) => p.kind === 'evening')).toBe(true);
  });

  it('au plus 14 jours', () => {
    const many = Array.from({ length: 20 }, (_, d) => intake(`i${d}`, at(8, 0, 1 + d)));
    expect(planNotifications(many, settings, { now }).filter((p) => p.kind === 'evening')).toHaveLength(14);
  });
});
