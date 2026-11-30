// Historique des prescriptions côté patient (#208) : prescriptions arrêtées comprises, versions de la plus récente à la plus ancienne.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<[string, unknown[]]> = [];
let result: { data: unknown; error: { message: string } | null } = { data: [], error: null };
const chain: Record<string, unknown> = {};
for (const m of ['select', 'eq', 'order'])
  chain[m] = (...a: unknown[]) => {
    calls.push([m, a]);
    return chain;
  };
(chain as { then: unknown }).then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => chain } }));

import { fetchPrescriptionHistory } from './api';

const version = (n: number, dosage: string) => ({
  id: `v${n}`,
  prescription_id: 'rx1',
  patient_id: 'p1',
  version: n,
  medication: 'MedDemo',
  dosage,
  times_of_day: ['08:00:00'],
  start_date: '2026-11-01',
  end_date: null,
  active: true,
  valid_from: '2026-11-01T08:00:00Z',
  replaced_at: '2026-11-10T08:00:00Z',
  changed_by: 'd1',
});

beforeEach(() => {
  calls.length = 0;
  result = { data: [], error: null };
});

describe('fetchPrescriptionHistory', () => {
  it('ne filtre pas sur « active » : les ordonnances arrêtées sont lues aussi', async () => {
    await fetchPrescriptionHistory('p1');
    expect(calls).toContainEqual(['eq', ['patient_id', 'p1']]);
    expect(calls.some(([m, a]) => m === 'eq' && a[0] === 'active')).toBe(false);
    expect(String(calls.find(([m]) => m === 'select')?.[1][0])).toContain('prescription_versions');
  });

  it('range les versions de la plus récente à la plus ancienne et sépare la prescription actuelle', async () => {
    result = {
      data: [
        {
          id: 'rx1',
          patient_id: 'p1',
          medication: 'MedDemo',
          dosage: '3 cp',
          active: false,
          prescription_versions: [version(1, '1 cp'), version(3, '2,5 cp'), version(2, '2 cp')],
        },
      ],
      error: null,
    };
    const [item] = await fetchPrescriptionHistory('p1');
    expect(item?.current).toMatchObject({ id: 'rx1', dosage: '3 cp', active: false });
    expect(item?.current).not.toHaveProperty('prescription_versions');
    expect(item?.versions.map((v) => v.version)).toEqual([3, 2, 1]);
  });

  it('une prescription jamais modifiée a une liste de versions vide', async () => {
    result = { data: [{ id: 'rx2', patient_id: 'p1', prescription_versions: [] }], error: null };
    const [item] = await fetchPrescriptionHistory('p1');
    expect(item?.versions).toEqual([]);
  });
});
