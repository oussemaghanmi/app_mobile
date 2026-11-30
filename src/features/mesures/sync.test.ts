import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readImportSettings, saveImportSettings, type HealthStoreAdapter } from './healthImport';
import { syncHealthStore } from './sync';

const now = new Date('2026-11-30T12:00:00Z');
const fakeAdapter = (granted: string[], available = true) =>
  ({
    source: 'health_connect',
    status: vi.fn(async () => ({ available, granted })),
    requestAccess: vi.fn(),
    readSince: vi.fn(async () => [
      { type: 'heart_rate', id: 'a', origin: 'w', time: '2026-11-30T08:00:00Z', value1: 70, unit: 'bpm' },
      { type: 'heart_rate', id: 'b', origin: 'w', time: '2026-11-30T09:00:00Z', value1: 71, unit: 'bpm' },
    ]),
    openSettings: vi.fn(),
  }) satisfies HealthStoreAdapter;
const deps = () => ({
  listTypes: vi.fn(async () => [
    { code: 'heart_rate', valueCount: 1 as const, units: ['bpm'], label: null, custom: false },
  ]),
  existingRefs: vi.fn(async () => new Set(['w:a'])),
  importRows: vi.fn(async (rows: unknown[]) => rows.length),
});

describe('synchronisation (#124)', () => {
  beforeEach(() => localStorage.clear());

  it('sans consentement (import désactivé) : rien n’est lu', async () => {
    const a = fakeAdapter(['heart_rate']);
    expect(await syncHealthStore(a, deps(), now)).toBeNull();
    expect(a.readSince).not.toHaveBeenCalled();
  });

  it('ne lit que les types choisis ET autorisés ; dédoublonne ; date de synchronisation enregistrée', async () => {
    saveImportSettings({ enabled: true, types: ['heart_rate', 'blood_pressure'], lastSync: null });
    const a = fakeAdapter(['heart_rate']);
    const d = deps();
    const res = await syncHealthStore(a, d, now);
    expect(a.readSince).toHaveBeenCalledWith(expect.any(Date), ['heart_rate']);
    expect(res).toMatchObject({ imported: 1, duplicates: 1 });
    expect(d.importRows).toHaveBeenCalledWith([
      expect.objectContaining({ source_ref: 'w:b', source: 'health_connect' }),
    ]);
    expect(readImportSettings().lastSync).toBe(now.toISOString());
  });

  it('autorisations retirées dans Health Connect : rien n’est lu', async () => {
    saveImportSettings({ enabled: true, types: ['heart_rate'], lastSync: null });
    const a = fakeAdapter([]);
    expect(await syncHealthStore(a, deps(), now)).toBeNull();
    expect(a.readSince).not.toHaveBeenCalled();
  });

  it('Health Connect indisponible (Android 13 ou plus ancien) : rien', async () => {
    saveImportSettings({ enabled: true, types: ['heart_rate'], lastSync: null });
    const a = fakeAdapter(['heart_rate'], false);
    expect(await syncHealthStore(a, deps(), now)).toBeNull();
  });
});
