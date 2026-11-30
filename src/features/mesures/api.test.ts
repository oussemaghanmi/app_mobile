// Couche d'accès des mesures de santé (#122) : contrat des migrations 0015 et 0016.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<[string, unknown[]]> = [];
let result: { data: unknown; error: { message: string } | null; count?: number } = {
  data: null,
  error: null,
};
const chain: Record<string, unknown> = {};
for (const m of ['select', 'insert', 'delete', 'eq', 'gte', 'order', 'limit'])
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

import {
  SERIES_LIMIT,
  addMeasurement,
  countImported,
  deleteImported,
  deleteMeasurement,
  listMeasurements,
  listMeasurementsSince,
  listTypes,
} from './api';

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

  it('graphiques : mesures des 30 derniers jours de la personne, sans filtre de patient (le RLS limite aux siennes)', async () => {
    result = {
      data: [
        {
          id: 'm1',
          kind: 'heart_rate',
          value_1: '72',
          value_2: null,
          unit: 'bpm',
          measured_at: '2026-11-29T10:00:00Z',
          source: 'ble',
        },
      ],
      error: null,
    };
    const before = Date.now();
    const rows = await listMeasurementsSince(30);
    expect(rows).toEqual([
      {
        id: 'm1',
        kind: 'heart_rate',
        value1: 72,
        value2: null,
        unit: 'bpm',
        measuredAt: '2026-11-29T10:00:00Z',
        source: 'ble',
      },
    ]);
    expect(calls.map((c) => c[0])).toEqual(['from', 'select', 'gte', 'order', 'limit']);
    expect(calls[0]).toEqual(['from', ['health_measurements']]);
    const since = new Date(calls[2][1][1] as string).getTime();
    expect(calls[2][1][0]).toBe('measured_at');
    expect(Math.abs(since - (before - 30 * 86400_000))).toBeLessThan(5000);
    expect(calls[3]).toEqual(['order', ['measured_at', { ascending: false }]]);
    expect(calls[4]).toEqual(['limit', [SERIES_LIMIT]]);
  });

  it('graphiques d’un patient affecté : filtre explicite sur le patient', async () => {
    result = { data: [], error: null };
    await listMeasurementsSince(30, 'patient-1');
    expect(calls.map((c) => c[0])).toEqual(['from', 'select', 'gte', 'eq', 'order', 'limit']);
    expect(calls[3]).toEqual(['eq', ['patient_id', 'patient-1']]);
  });

  it('graphiques : une erreur de la base remonte', async () => {
    result = { data: null, error: { message: 'boom' } };
    await expect(listMeasurementsSince(30)).rejects.toThrow();
  });

  it('mesures importées : un décompte par source d’import, jamais « manual »', async () => {
    result = { data: null, error: null, count: 4 };
    const counts = await countImported();
    expect(Object.keys(counts).sort()).toEqual([
      'ble',
      'cloud_vendor',
      'file_import',
      'health_connect',
      'health_kit',
      'screen_scan',
    ]);
    expect(Object.values(counts).every((n) => n === 4)).toBe(true);
    const sources = calls.filter((c) => c[0] === 'eq').map((c) => c[1][1]);
    expect(sources).not.toContain('manual');
    expect(
      calls.filter((c) => c[0] === 'select').every((c) => (c[1][1] as { head: boolean }).head === true),
    ).toBe(true);
  });

  it('mesures importées : une erreur de la base remonte', async () => {
    result = { data: null, error: { message: 'boom' } };
    await expect(countImported()).rejects.toThrow('boom');
  });

  it('suppression des mesures importées : filtre sur la source donnée', async () => {
    await deleteImported('health_connect');
    expect(calls.map((c) => c[0])).toEqual(['from', 'delete', 'eq']);
    expect(calls[0]).toEqual(['from', ['health_measurements']]);
    expect(calls[2]).toEqual(['eq', ['source', 'health_connect']]);
  });

  it('une saisie à la main n’est JAMAIS supprimée par cette fonction (source manuelle ou inconnue refusée)', async () => {
    for (const source of ['manual', '', 'autre']) {
      calls.length = 0;
      await expect(deleteImported(source)).rejects.toThrow();
      expect(calls).toEqual([]);
    }
  });
});
