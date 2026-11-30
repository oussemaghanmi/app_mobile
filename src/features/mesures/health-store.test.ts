// Conversion des enregistrements du magasin de santé (#124) : vérifications techniques seulement, rien n'est converti.
import { describe, expect, it } from 'vitest';
import { chunk, syncWindowStart, toImportRows, type HealthStoreRecord } from './health-store';
import type { MeasurementType } from './types';

const types: MeasurementType[] = [
  { code: 'heart_rate', valueCount: 1, units: ['bpm'], label: null, custom: false },
  { code: 'blood_pressure', valueCount: 2, units: ['mmHg'], label: null, custom: false },
  { code: 'blood_glucose', valueCount: 1, units: ['mg/dL', 'mmol/L'], label: null, custom: false },
  { code: 'body_temperature', valueCount: 1, units: ['°C', '°F'], label: null, custom: false },
  { code: 'custom_ab', valueCount: 1, units: ['bpm'], label: 'Mon capteur', custom: true },
];
const now = new Date('2026-11-30T12:00:00Z');
const rec = (o: Partial<HealthStoreRecord>): HealthStoreRecord => ({
  type: 'heart_rate',
  id: 'r1',
  value1: 70,
  unit: 'bpm',
  time: '2026-11-30T08:00:00Z',
  ...o,
});

describe('toImportRows', () => {
  it('fréquence cardiaque, tension avec ses deux valeurs, glycémie dans l’unité du magasin', () => {
    const { rows, skipped } = toImportRows(
      [
        rec({}),
        rec({ type: 'blood_pressure', id: 'bp', value1: 121, value2: 79, unit: 'mmHg' }),
        rec({ type: 'blood_glucose', id: 'bg', value1: 5.4, unit: 'mmol/L' }),
      ],
      types,
      now,
    );
    expect(skipped).toEqual({});
    expect(rows).toEqual([
      {
        kind: 'heart_rate',
        value_1: 70,
        value_2: null,
        unit: 'bpm',
        measured_at: '2026-11-30T08:00:00.000Z',
        source_ref: 'r1',
      },
      {
        kind: 'blood_pressure',
        value_1: 121,
        value_2: 79,
        unit: 'mmHg',
        measured_at: '2026-11-30T08:00:00.000Z',
        source_ref: 'bp',
      },
      {
        kind: 'blood_glucose',
        value_1: 5.4,
        value_2: null,
        unit: 'mmol/L',
        measured_at: '2026-11-30T08:00:00.000Z',
        source_ref: 'bg',
      },
    ]);
  });

  it('type inconnu du registre : ignoré et compté, jamais une erreur', () => {
    const { rows, skipped } = toImportRows([rec({ type: 'steps', unit: 'count' })], types, now);
    expect(rows).toEqual([]);
    expect(skipped).toEqual({ unknown_type: 1 });
  });

  it('un type personnalisé n’est jamais alimenté par le magasin', () => {
    expect(toImportRows([rec({ type: 'custom_ab' })], types, now).skipped).toEqual({ unknown_type: 1 });
  });

  it('données manquantes ou invalides ignorées : unité, valeurs, date, identifiant', () => {
    const { rows, skipped } = toImportRows(
      [
        rec({ id: 'u', unit: 'mmHg' }),
        rec({ id: 'v0', value1: 0 }),
        rec({ id: 'vn', value1: Number.NaN }),
        rec({ id: 'v2', value2: 60 }),
        rec({ id: 'bp', type: 'blood_pressure', value1: 120, unit: 'mmHg' }),
        rec({ id: 'd', time: 'pas une date' }),
        rec({ id: 'f', time: '2026-11-30T12:10:00Z' }),
        rec({ id: '' }),
        rec({ id: 'x'.repeat(201) }),
      ],
      types,
      now,
    );
    expect(rows).toEqual([]);
    expect(skipped).toEqual({ unit: 1, value: 4, date: 2, id: 2 });
  });

  it('tolérance de 5 minutes pour l’horloge des appareils, comme la base', () => {
    expect(toImportRows([rec({ time: '2026-11-30T12:04:00Z' })], types, now).rows).toHaveLength(1);
  });

  it('un même identifiant lu deux fois n’est envoyé qu’une fois', () => {
    const { rows, skipped } = toImportRows([rec({}), rec({})], types, now);
    expect(rows).toHaveLength(1);
    expect(skipped).toEqual({ id: 1 });
  });

  it('arrondi à 4 décimales, sans conversion d’unité', () => {
    const { rows } = toImportRows(
      [rec({ type: 'body_temperature', value1: 36.699999999, unit: '°C' })],
      types,
      now,
    );
    expect(rows[0]).toMatchObject({ value_1: 36.7, unit: '°C' });
  });
});

describe('chunk', () => {
  it('découpe en lots de taille limitée', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 500)).toEqual([]);
  });
});

describe('syncWindowStart', () => {
  it('première synchronisation : 30 jours', () => {
    expect(syncWindowStart(null, now).toISOString()).toBe('2026-10-31T12:00:00.000Z');
  });
  it('ensuite : depuis la dernière synchronisation moins 24 h de recouvrement', () => {
    expect(syncWindowStart('2026-11-29T12:00:00Z', now).toISOString()).toBe('2026-11-28T12:00:00.000Z');
  });
  it('jamais plus de 30 jours en arrière', () => {
    expect(syncWindowStart('2026-01-01T00:00:00Z', now).toISOString()).toBe('2026-10-31T12:00:00.000Z');
  });
});
