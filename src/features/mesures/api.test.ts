// Couche d'accès des mesures de santé (#122) : contrat des migrations 0015 et 0016.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<[string, unknown[]]> = [];
let result: { data: unknown; error: { message: string } | null } = { data: null, error: null };
const chain: Record<string, unknown> = {};
for (const m of ['select', 'insert', 'delete', 'eq', 'order', 'limit'])
  chain[m] = (...a: unknown[]) => {
    calls.push([m, a]);
    return chain;
  };
(chain as { then: unknown }).then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (t: string) => {
      calls.push(['from', [t]]);
      return chain;
    },
  },
}));

import { addMeasurement, deleteMeasurement, listMeasurements, listTypes } from './api';

beforeEach(() => {
  calls.length = 0;
  result = { data: null, error: null };
});

describe('mesures/api', () => {
  it('liste les types : standard (patient_id nul) et personnalisés', async () => {
    result = {
      data: [
        { code: 'heart_rate', value_count: 1, units: ['bpm'], label: null, patient_id: null },
        { code: 'blood_pressure', value_count: 2, units: ['mmHg'], label: null, patient_id: null },
        { code: 'custom_ab', value_count: 1, units: ['u'], label: 'Mon capteur', patient_id: 'p1' },
      ],
      error: null,
    };
    const types = await listTypes();
    expect(types).toEqual([
      { code: 'heart_rate', valueCount: 1, units: ['bpm'], label: null, custom: false },
      { code: 'blood_pressure', valueCount: 2, units: ['mmHg'], label: null, custom: false },
      { code: 'custom_ab', valueCount: 1, units: ['u'], label: 'Mon capteur', custom: true },
    ]);
    expect(calls[0]).toEqual(['from', ['measurement_types']]);
  });

  it('liste les mesures récentes, la plus récente d’abord, avec une limite', async () => {
    result = {
      data: [
        {
          id: 'm1',
          kind: 'blood_pressure',
          value_1: 120,
          value_2: 80,
          unit: 'mmHg',
          measured_at: '2026-12-01T10:00:00Z',
          source: 'manual',
        },
      ],
      error: null,
    };
    const list = await listMeasurements(30);
    expect(list).toEqual([
      {
        id: 'm1',
        kind: 'blood_pressure',
        value1: 120,
        value2: 80,
        unit: 'mmHg',
        measuredAt: '2026-12-01T10:00:00Z',
        source: 'manual',
      },
    ]);
    expect(calls).toContainEqual(['order', ['measured_at', { ascending: false }]]);
    expect(calls).toContainEqual(['limit', [30]]);
  });

  it('saisie manuelle : colonnes du contrat, source « manual », jamais de patient_id (la base le pose)', async () => {
    await addMeasurement({
      kind: 'blood_glucose',
      value1: 5.6,
      value2: null,
      unit: 'mmol/L',
      measuredAt: '2026-12-01T10:00:00.000Z',
    });
    expect(calls).toContainEqual([
      'insert',
      [
        {
          kind: 'blood_glucose',
          value_1: 5.6,
          value_2: null,
          unit: 'mmol/L',
          measured_at: '2026-12-01T10:00:00.000Z',
          source: 'manual',
        },
      ],
    ]);
  });

  it('refus de la base : erreur levée (jamais affichée telle quelle)', async () => {
    result = { data: null, error: { message: 'unité non prévue pour ce type de mesure' } };
    await expect(
      addMeasurement({
        kind: 'heart_rate',
        value1: 70,
        value2: null,
        unit: 'x',
        measuredAt: '2026-12-01T10:00:00.000Z',
      }),
    ).rejects.toThrow();
  });

  it('suppression par identifiant', async () => {
    await deleteMeasurement('m1');
    expect(calls).toContainEqual(['delete', []]);
    expect(calls).toContainEqual(['eq', ['id', 'm1']]);
  });
});
