// Délai adapté à la routine (#205) : règles, puis ÉVALUATION sur routines SIMULÉES, critères posés AVANT la mesure.
import { describe, expect, it, vi } from 'vitest';
import {
  LATE_MINUTES,
  MAX_DELAY,
  MIN_DELAY,
  MIN_SAMPLES,
  routineDelays,
  slotKey,
  type CheckSample,
} from './routine';
import { planNotifications } from './followups';

const DAY = 24 * 3600_000;
const day0 = new Date(2026, 9, 1, 0, 0, 0, 0);
const at = (d: number, h: number, m = 0) => new Date(day0.getTime() + d * DAY + (h * 60 + m) * 60_000);
const sample = (d: number, delayMin: number, h = 8, slot = 'rx1@08:00'): CheckSample => ({
  slot,
  scheduledAt: at(d, h),
  takenAt: new Date(at(d, h).getTime() + delayMin * 60_000),
});

describe('règles (#205)', () => {
  it('démarrage à froid : moins de MIN_SAMPLES cochages → délai fixe', () => {
    const s = Array.from({ length: MIN_SAMPLES - 1 }, (_, d) => sample(d, 40));
    const r = routineDelays(s, 60, at(10, 12)).get('rx1@08:00')!;
    expect(r).toMatchObject({ adapted: false, delayMinutes: 60, medianMinutes: null });
  });

  it('routine régulière (cochage à +40 min) → délai calculé autour de la routine', () => {
    const s = Array.from({ length: 14 }, (_, d) => sample(d, 40 + ((d % 3) - 1) * 5)); // 35, 40, 45
    const r = routineDelays(s, 60, at(15, 12)).get('rx1@08:00')!;
    expect(r.adapted).toBe(true);
    expect(r.medianMinutes).toBe(40);
    expect(r.delayMinutes).toBe(55); // 40 + 2 × 1,4826 × 5 = 54,8 → 55
  });

  it('cochages groupés (même minute) et très tardifs écartés', () => {
    const s: CheckSample[] = Array.from({ length: 8 }, (_, d) => sample(d, 20));
    // le soir du jour 9, deux prises cochées dans la même minute (rattrapage)
    s.push({ slot: 'rx1@08:00', scheduledAt: at(9, 8), takenAt: at(9, 21) });
    s.push({ slot: 'rx2@13:00', scheduledAt: at(9, 13), takenAt: new Date(at(9, 21).getTime() + 20_000) });
    s.push(sample(10, LATE_MINUTES + 1));
    const r = routineDelays(s, 60, at(12, 12)).get('rx1@08:00')!;
    expect(r).toMatchObject({ samples: 8, excludedGrouped: 1, excludedLate: 1, medianMinutes: 20 });
  });

  it('bornes : jamais moins de MIN_DELAY ni plus de MAX_DELAY', () => {
    const early = routineDelays(
      Array.from({ length: 10 }, (_, d) => sample(d, 0)),
      60,
      at(11, 12),
    );
    expect(early.get('rx1@08:00')!.delayMinutes).toBe(MIN_DELAY);
    const late = routineDelays(
      Array.from({ length: 10 }, (_, d) => sample(d, 100 + (d % 2) * 70)),
      60,
      at(11, 12),
    );
    expect(late.get('rx1@08:00')!.delayMinutes).toBe(MAX_DELAY);
  });

  it('l’heure prescrite n’est jamais modifiée : seul le suivi suit le délai adapté', () => {
    const plan = planNotifications(
      [{ intakeId: 'a', at: at(20, 8), medication: 'M', dosage: '' }],
      { enabled: true, delayMinutes: 60, adaptive: true },
      { now: at(20, 7), delayFor: () => 95 },
    );
    expect(plan[0]).toMatchObject({ kind: 'reminder', at: at(20, 8) });
    expect(plan[1]).toMatchObject({ kind: 'followup', at: at(20, 9, 35) });
  });

  it('calcul local : aucun appel réseau', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    routineDelays(
      Array.from({ length: 10 }, (_, d) => sample(d, 30)),
      60,
      at(11, 12),
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('créneau : prescription et heure locale', () => {
    expect(slotKey('rx1', at(0, 8, 5))).toBe('rx1@08:05');
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Évaluation sur routines simulées. CRITÈRES POSÉS AVANT LA MESURE :
//   A. routine régulière et routine qui dérive : le délai adapté envoie AU PLUS autant de suivis « inutiles » (prise
//      cochée dans les 10 minutes qui suivent le suivi) que le délai fixe court (30 min) ;
//   B. prises oubliées : 100 % reçoivent un suivi avec le délai adapté (l'adaptation ne fait rien perdre) ;
//   C. personne qui coche le soir les prises du matin : retour au délai fixe (cochages très tardifs écartés) ;
//   D. délais toujours dans [MIN_DELAY, MAX_DELAY].
// Limite : la personne simulée ne réagit pas aux suivis ; on mesure le moment des suivis, pas leur effet.
// ---------------------------------------------------------------------------------------------------------------
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());

type Routine = (day: number, r: () => number) => number | null; // délai de cochage (min) ou null (oubli)
const ROUTINES: Record<string, Routine> = {
  reguliere: (_d, r) => 40 + 8 * gauss(r),
  derive: (d, r) => 20 + (15 * d) / 56 + 6 * gauss(r),
  coche_le_soir: (_d, r) => 12 * 60 + 20 * gauss(r),
  oublie: (_d, r) => (r() < 0.3 ? null : 15 + 5 * gauss(r)),
};

interface Metrics {
  sent: number;
  unnecessary: number;
  forgotten: number;
  forgottenCovered: number;
  days: number;
  delays: number[];
}

function evaluate(routine: Routine, strategy: 'fixe30' | 'fixe60' | 'adapte', seed: number): Metrics {
  const r = rng(seed);
  const delays = Array.from({ length: 56 }, (_, d) => routine(d, r));
  const m: Metrics = { sent: 0, unnecessary: 0, forgotten: 0, forgottenCovered: 0, days: 0, delays: [] };
  for (let d = 28; d < 56; d++) {
    let delay = strategy === 'fixe30' ? 30 : 60;
    if (strategy === 'adapte') {
      const history: CheckSample[] = [];
      for (let k = d - 28; k < d; k++) {
        const v = delays[k];
        if (v !== null) history.push(sample(k, v));
      }
      const res = routineDelays(history, 60, at(d, 0)).get('rx1@08:00');
      delay = res?.delayMinutes ?? 60;
      m.delays.push(delay);
    }
    const check = delays[d];
    const sent = check === null || Math.max(0, check) > delay;
    m.days += 1;
    if (sent) m.sent += 1;
    if (sent && check !== null && check - delay <= 10) m.unnecessary += 1;
    if (check === null) {
      m.forgotten += 1;
      if (sent) m.forgottenCovered += 1;
    }
  }
  return m;
}

describe('évaluation sur routines simulées (#205)', () => {
  const results: Record<string, Record<string, Metrics>> = {};
  for (const [name, routine] of Object.entries(ROUTINES)) {
    results[name] = {
      fixe30: evaluate(routine, 'fixe30', 7),
      fixe60: evaluate(routine, 'fixe60', 7),
      adapte: evaluate(routine, 'adapte', 7),
    };
  }
  // Chiffres reportés tels quels dans docs/IA.md.
  const pct = (a: number, b: number) => `${Math.round((100 * a) / Math.max(1, b))} %`;
  console.log(
    Object.entries(results)
      .map(([name, s]) =>
        ['fixe30', 'fixe60', 'adapte']
          .map(
            (k) =>
              `${name}/${k}: suivis ${pct(s[k].sent, s[k].days)}, inutiles ${pct(s[k].unnecessary, s[k].days)}` +
              (s[k].forgotten ? `, oublis couverts ${pct(s[k].forgottenCovered, s[k].forgotten)}` : '') +
              (k === 'adapte' ? `, délais ${Math.min(...s[k].delays)}–${Math.max(...s[k].delays)} min` : ''),
          )
          .join('\n'),
      )
      .join('\n'),
  );

  it('A. régulière et dérive : pas plus de suivis inutiles qu’avec le délai fixe de 30 min', () => {
    for (const name of ['reguliere', 'derive']) {
      expect(results[name].adapte.unnecessary).toBeLessThanOrEqual(results[name].fixe30.unnecessary);
    }
  });
  it('B. oublis : 100 % reçoivent un suivi', () => {
    const o = results.oublie.adapte;
    expect(o.forgotten).toBeGreaterThan(0);
    expect(o.forgottenCovered).toBe(o.forgotten);
  });
  it('C. cochage le soir : retour au délai fixe', () => {
    expect(new Set(results.coche_le_soir.adapte.delays)).toEqual(new Set([60]));
  });
  it('D. délais dans les bornes', () => {
    for (const s of Object.values(results))
      for (const d of s.adapte.delays) {
        expect(d).toBeGreaterThanOrEqual(MIN_DELAY);
        expect(d).toBeLessThanOrEqual(MAX_DELAY);
      }
  });
});

describe('compteurs locaux (#205)', () => {
  it('suivi passé non coché à temps = envoyé ; coché dans les 30 min ensuite = compté', async () => {
    const { followUpStats } = await import('./routine');
    const log = [
      { intakeId: 'a', at: at(1, 9).getTime() }, // cochée avant : jamais envoyé
      { intakeId: 'b', at: at(1, 9).getTime() }, // cochée 10 min après
      { intakeId: 'c', at: at(1, 9).getTime() }, // jamais cochée
      { intakeId: 'd', at: at(9, 9).getTime() }, // à venir
    ];
    const taken = new Map<string, Date | null>([
      ['a', at(1, 8, 30)],
      ['b', at(1, 9, 10)],
      ['c', null],
      ['d', null],
    ]);
    expect(followUpStats(log, taken, at(2, 0))).toEqual({ sent: 2, checkedWithin30: 1 });
  });
});
