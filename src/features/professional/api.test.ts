// Écriture des prescriptions par le médecin (#203) : la note « si prise oubliée » est envoyée telle quelle, ou null.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<[string, unknown[]]> = [];
const chain: Record<string, unknown> = {};
for (const m of ['insert', 'update', 'eq'])
  chain[m] = (...a: unknown[]) => {
    calls.push([m, a]);
    return chain;
  };
(chain as { then: unknown }).then = (res: (v: unknown) => unknown) =>
  Promise.resolve({ data: null, error: null }).then(res);
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => chain } }));

import { createPrescription, updatePrescription } from './api';

const input = (missed_dose_note: string) => ({
  medication: ' Exemplium ',
  dosage: ' 1 cp ',
  times_of_day: ['20:00', '08:00'],
  start_date: '2026-12-01',
  end_date: '',
  missed_dose_note,
});

beforeEach(() => {
  calls.length = 0;
});

describe('professional/api — note « si prise oubliée »', () => {
  it('création : la note est envoyée avec les autres colonnes', async () => {
    await createPrescription('p1', 'd1', input('Appeler le cabinet.'));
    expect(calls[0]).toEqual([
      'insert',
      [
        {
          medication: 'Exemplium',
          dosage: '1 cp',
          times_of_day: ['08:00', '20:00'],
          start_date: '2026-12-01',
          end_date: null,
          missed_dose_note: 'Appeler le cabinet.',
          patient_id: 'p1',
          prescribed_by: 'd1',
        },
      ],
    ]);
  });

  it('une note vide ou faite d’espaces devient null (la base refuse une note vide)', async () => {
    await createPrescription('p1', 'd1', input('   \n '));
    expect((calls[0]![1][0] as Record<string, unknown>).missed_dose_note).toBeNull();
    calls.length = 0;
    await updatePrescription('rx1', input(''));
    expect((calls[0]![1][0] as Record<string, unknown>).missed_dose_note).toBeNull();
  });

  it('modification : la note est retouchée ; les espaces autour sont retirés, le texte au milieu reste identique', async () => {
    await updatePrescription('rx1', input('  Ligne 1\nLigne 2  '));
    expect(calls[0]).toEqual(['update', [expect.objectContaining({ missed_dose_note: 'Ligne 1\nLigne 2' })]]);
    expect(calls).toContainEqual(['eq', ['id', 'rx1']]);
  });
});
