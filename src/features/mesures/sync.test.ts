// Synchronisation du magasin de santé (#124) : rien sans consentement, seuls les types accordés, lots de 500.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from './api';
import type { HealthStoreAdapter, HealthStoreRecord } from './health-store';
import { syncHealthStore } from './sync';
import type { MeasurementType } from './types';

vi.mock('./api', () => ({
  getStoreConnection: vi.fn(),
  importMeasurements: vi.fn(),
}));

const types: MeasurementType[] = [
  { code: 'heart_rate', valueCount: 1, units: ['bpm'], label: null, custom: false },
  { code: 'blood_pressure', valueCount: 2, units: ['mmHg'], label: null, custom: false },
];
const now = new Date('2026-11-30T12:00:00Z');

function fakeAdapter(records: HealthStoreRecord[], granted = ['heart_rate', 'blood_pressure']) {
  return {
    source: 'health_connect',
    denialVisible: true,
    availability: vi.fn().mockResolvedValue('available'),
    requestAccess: vi.fn(),
    grantedTypes: vi.fn().mockResolvedValue(granted),
    readSince: vi.fn().mockResolvedValue(records),
    revoke: vi.fn(),
    openSettings: vi.fn(),
  } satisfies HealthStoreAdapter;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.mocked(api.getStoreConnection).mockResolvedValue({
    id: 'd1',
    createdAt: '2026-11-01T00:00:00Z',
    lastSyncAt: null,
  });
  vi.mocked(api.importMeasurements).mockImplementation(async (_s, rows) => rows.length);
});

describe('syncHealthStore', () => {
  it('sans consentement en base : aucune lecture du magasin', async () => {
    vi.mocked(api.getStoreConnection).mockResolvedValue(null);
    const a = fakeAdapter([]);
    expect(await syncHealthStore(a, types, now)).toEqual({ status: 'no_consent' });
    expect(a.grantedTypes).not.toHaveBeenCalled();
    expect(a.readSince).not.toHaveBeenCalled();
    expect(api.importMeasurements).not.toHaveBeenCalled();
  });

  it('aucun type accordé : rien n’est lu', async () => {
    const a = fakeAdapter([], []);
    expect(await syncHealthStore(a, types, now)).toEqual({ status: 'no_permission' });
    expect(a.readSince).not.toHaveBeenCalled();
  });

  it('magasin indisponible : rien n’est lu', async () => {
    const a = fakeAdapter([]);
    a.availability.mockResolvedValue('unsupported');
    expect(await syncHealthStore(a, types, now)).toEqual({ status: 'unavailable' });
    expect(a.readSince).not.toHaveBeenCalled();
  });

  it('lit seulement les types accordés, sur la fenêtre calculée, et envoie les lignes valides', async () => {
    const a = fakeAdapter(
      [
        { type: 'heart_rate', id: 'r1', value1: 70, unit: 'bpm', time: '2026-11-30T08:00:00Z' },
        { type: 'steps', id: 's1', value1: 7000, unit: 'count', time: '2026-11-30T08:00:00Z' },
      ],
      ['heart_rate'],
    );
    const res = await syncHealthStore(a, types, now);
    expect(a.readSince).toHaveBeenCalledWith(['heart_rate'], new Date('2026-10-31T12:00:00Z'), now);
    expect(res).toEqual({ status: 'done', read: 2, added: 1, skipped: { unknown_type: 1 } });
    expect(api.importMeasurements).toHaveBeenCalledWith('health_connect', [
      expect.objectContaining({ kind: 'heart_rate', source_ref: 'r1' }),
    ]);
  });

  it('plus de 500 lignes : plusieurs lots ; les doublons écartés par la base ne sont pas comptés', async () => {
    const records = Array.from({ length: 1201 }, (_, i) => ({
      type: 'heart_rate',
      id: `r${i}`,
      value1: 70,
      unit: 'bpm',
      time: '2026-11-30T08:00:00Z',
    }));
    vi.mocked(api.importMeasurements).mockImplementation(async (_s, rows) =>
      rows.length === 500 ? 0 : rows.length,
    );
    const res = await syncHealthStore(fakeAdapter(records), types, now);
    expect(vi.mocked(api.importMeasurements).mock.calls.map((c) => c[1].length)).toEqual([500, 500, 201]);
    expect(res).toMatchObject({ status: 'done', read: 1201, added: 201 });
  });

  it('rien de nouveau : un appel vide enregistre quand même la synchronisation', async () => {
    const res = await syncHealthStore(fakeAdapter([]), types, now);
    expect(api.importMeasurements).toHaveBeenCalledWith('health_connect', []);
    expect(res).toMatchObject({ status: 'done', added: 0 });
  });

  it('la date de dernière synchronisation limite la lecture (24 h de recouvrement)', async () => {
    vi.mocked(api.getStoreConnection).mockResolvedValue({
      id: 'd1',
      createdAt: '2026-11-01T00:00:00Z',
      lastSyncAt: '2026-11-30T06:00:00Z',
    });
    const a = fakeAdapter([]);
    await syncHealthStore(a, types, now);
    expect(a.readSince).toHaveBeenCalledWith(expect.any(Array), new Date('2026-11-29T06:00:00Z'), now);
  });
});
