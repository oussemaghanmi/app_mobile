import { describe, expect, it } from 'vitest';
import {
  FIRST_SYNC_DAYS,
  readStart,
  sourceRef,
  toRows,
  type KnownType,
  type StoreRecord,
} from './healthImport';

const TYPES: KnownType[] = [
  { code: 'heart_rate', valueCount: 1, units: ['bpm'] },
  { code: 'blood_pressure', valueCount: 2, units: ['mmHg'] },
  { code: 'blood_glucose', valueCount: 1, units: ['mg/dL', 'mmol/L'] },
];
const now = new Date('2026-11-30T12:00:00Z');
const rec = (over: Partial<StoreRecord> = {}): StoreRecord => ({
  type: 'heart_rate',
  id: 'r1#0',
  origin: 'com.example.watch',
  time: '2026-11-30T08:00:00Z',
  value1: 72,
  unit: 'bpm',
  ...over,
});

describe('conversion Health Connect → health_measurements (#124)', () => {
  it('trois types avec leur unité ; tension avec ses deux valeurs ; source et référence', () => {
    const { rows } = toRows(
      [
        rec(),
        rec({ type: 'blood_pressure', id: 'bp1', value1: 120.4, value2: 79.6, unit: 'mmHg' }),
        rec({ type: 'blood_glucose', id: 'g1', value1: 5.4321, unit: 'mmol/L' }),
      ],
      'health_connect',
      TYPES,
      new Set(),
      now,
    );
    expect(rows).toEqual([
      expect.objectContaining({
        kind: 'heart_rate',
        value_1: 72,
        value_2: null,
        unit: 'bpm',
        source: 'health_connect',
        source_ref: 'com.example.watch:r1#0',
      }),
      expect.objectContaining({ kind: 'blood_pressure', value_1: 120.4, value_2: 79.6, unit: 'mmHg' }),
      expect.objectContaining({ kind: 'blood_glucose', value_1: 5.43, unit: 'mmol/L' }),
    ]);
  });

  it('aucun doublon après deux synchronisations (références déjà enregistrées, ou répétées dans le lot)', () => {
    const first = toRows([rec(), rec()], 'health_connect', TYPES, new Set(), now);
    expect(first.rows).toHaveLength(1);
    expect(first.duplicates).toBe(1);
    const second = toRows(
      [rec()],
      'health_connect',
      TYPES,
      new Set(first.rows.map((r) => r.source_ref)),
      now,
    );
    expect(second.rows).toHaveLength(0);
    expect(second.duplicates).toBe(1);
  });

  it('type absent du registre : ignoré et compté, jamais une erreur', () => {
    const r = toRows(
      [rec({ type: 'oxygen_saturation', unit: '%' })],
      'health_connect',
      TYPES,
      new Set(),
      now,
    );
    expect(r).toMatchObject({ rows: [], unknownType: 1 });
  });

  it('données invalides écartées : unité, valeurs manquantes, valeur nulle, date future ou illisible', () => {
    const r = toRows(
      [
        rec({ unit: '%' }),
        rec({ type: 'blood_pressure', id: 'x', unit: 'mmHg' }), // diastolique absente
        rec({ id: 'y', value1: 0 }),
        rec({ id: 'z', value1: Number.NaN }),
        rec({ id: 'f', time: '2026-11-30T13:00:00Z' }),
        rec({ id: 'd', time: 'hier' }),
      ],
      'health_connect',
      TYPES,
      new Set(),
      now,
    );
    expect(r).toMatchObject({ rows: [], invalid: 6 });
  });

  it('référence bornée à 200 caractères (contrainte de la base)', () => {
    expect(sourceRef(rec({ id: 'x'.repeat(300) }))).toHaveLength(200);
  });

  it('début de lecture : 30 jours au premier passage, puis dernière synchronisation moins 1 h', () => {
    expect(readStart({ enabled: true, types: [], lastSync: null }, now).getTime()).toBe(
      now.getTime() - FIRST_SYNC_DAYS * 24 * 3600_000,
    );
    expect(readStart({ enabled: true, types: [], lastSync: '2026-11-30T10:00:00Z' }, now).toISOString()).toBe(
      '2026-11-30T09:00:00.000Z',
    );
  });
});
