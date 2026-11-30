import { aggregateDaily, buildSeries, glucoseUnits, MAX_POINTS, scaleOf } from './chart';
import type { Measurement } from './types';

const NOW = new Date('2026-11-30T12:00:00Z');
let n = 0;
const m = (over: Partial<Measurement>): Measurement => ({
  id: `m${++n}`,
  kind: 'heart_rate',
  value1: 70,
  value2: null,
  unit: 'bpm',
  measuredAt: '2026-11-29T08:00:00Z',
  source: 'manual',
  ...over,
});

describe('buildSeries', () => {
  it('garde le type demandé, dans la fenêtre, du plus ancien au plus récent', () => {
    const rows = [
      m({ measuredAt: '2026-11-29T08:00:00Z', value1: 71 }),
      m({ measuredAt: '2026-11-10T08:00:00Z', value1: 66 }),
      m({ kind: 'blood_glucose', unit: 'mg/dL', value1: 100 }),
      m({ measuredAt: '2026-10-01T08:00:00Z', value1: 99 }), // hors des 30 jours
      m({ measuredAt: '2026-12-05T08:00:00Z', value1: 99 }), // dans le futur : ignoré
    ];
    const s = buildSeries(rows, 'heart_rate', NOW);
    expect(s.points.map((p) => p.v1)).toEqual([66, 71]);
    expect(s.aggregated).toBe(false);
    expect(s.start).toBe(NOW.getTime() - 30 * 86400_000);
    expect(s.end).toBe(NOW.getTime());
  });

  it('chaque point garde sa source et son identifiant (rien n’est inventé ni arrondi)', () => {
    const s = buildSeries([m({ value1: 72.5, source: 'ble', id: 'x1' })], 'heart_rate', NOW);
    expect(s.points[0]).toMatchObject({ id: 'x1', v1: 72.5, v2: null, source: 'ble' });
  });

  it('tension : deux valeurs par point', () => {
    const s = buildSeries(
      [m({ kind: 'blood_pressure', unit: 'mmHg', value1: 120, value2: 80 })],
      'blood_pressure',
      NOW,
    );
    expect(s.points[0]).toMatchObject({ v1: 120, v2: 80 });
  });

  it('glycémie : filtre par unité, les unités ne sont jamais mélangées', () => {
    const rows = [
      m({ kind: 'blood_glucose', unit: 'mg/dL', value1: 100 }),
      m({ kind: 'blood_glucose', unit: 'mmol/L', value1: 5.6 }),
    ];
    expect(buildSeries(rows, 'blood_glucose', NOW, { unit: 'mmol/L' }).points.map((p) => p.v1)).toEqual([
      5.6,
    ]);
    expect(buildSeries(rows, 'blood_glucose', NOW, { unit: 'mg/dL' }).points.map((p) => p.v1)).toEqual([100]);
    expect(glucoseUnits(rows)).toEqual(['mg/dL', 'mmol/L']);
    expect(glucoseUnits([m({})])).toEqual([]);
  });

  it('au-delà de MAX_POINTS : moyenne par jour, signalée', () => {
    const rows = Array.from({ length: MAX_POINTS + 1 }, (_, i) =>
      m({
        measuredAt: `2026-11-${String(1 + (i % 28)).padStart(2, '0')}T0${i % 9}:00:00Z`,
        value1: 60 + (i % 5),
      }),
    );
    const s = buildSeries(rows, 'heart_rate', NOW);
    expect(s.aggregated).toBe(true);
    expect(s.points.length).toBeLessThanOrEqual(28);
  });

  it('aucune mesure : série vide', () => {
    expect(buildSeries([], 'heart_rate', NOW).points).toEqual([]);
  });
});

describe('aggregateDaily', () => {
  it('moyenne des valeurs d’un même jour, une décimale, source unique conservée ou « several »', () => {
    const t = (iso: string) => new Date(iso).getTime();
    const pts = [
      { id: 'a', t: t('2026-11-20T08:00:00'), v1: 70, v2: null, source: 'ble' },
      { id: 'b', t: t('2026-11-20T20:00:00'), v1: 75, v2: null, source: 'ble' },
      { id: 'c', t: t('2026-11-21T08:00:00'), v1: 80, v2: null, source: 'manual' },
      { id: 'd', t: t('2026-11-21T09:00:00'), v1: 61, v2: null, source: 'ble' },
    ];
    const out = aggregateDaily(pts);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ v1: 72.5, source: 'ble', count: 2 });
    expect(out[1]).toMatchObject({ v1: 70.5, source: 'several', count: 2 });
  });

  it('tension : moyenne de chaque valeur', () => {
    const t = new Date('2026-11-20T08:00:00').getTime();
    const out = aggregateDaily([
      { id: 'a', t, v1: 120, v2: 80, source: 'manual' },
      { id: 'b', t: t + 3600_000, v1: 130, v2: 90, source: 'manual' },
    ]);
    expect(out[0]).toMatchObject({ v1: 125, v2: 85 });
  });
});

describe('scaleOf', () => {
  it('bornes = plus petite et plus grande valeur, avec une marge ; jamais de seuil', () => {
    const s = scaleOf([60, 80]);
    expect(s.min).toBeLessThan(60);
    expect(s.max).toBeGreaterThan(80);
    expect(s.min).toBeGreaterThanOrEqual(0);
  });
  it('une seule valeur, ou valeurs égales : plage non nulle', () => {
    const s = scaleOf([70]);
    expect(s.max - s.min).toBeGreaterThan(0);
    expect(scaleOf([5, 5]).max).toBeGreaterThan(5);
  });
  it('pas de valeur : plage par défaut', () => {
    expect(scaleOf([])).toEqual({ min: 0, max: 1 });
  });
  it('l’axe ne descend jamais sous zéro', () => {
    expect(scaleOf([0, 10]).min).toBe(0);
  });
});
