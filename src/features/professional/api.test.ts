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
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => chain, rpc } }));

import { createPrescription, proposeMedication, suggestMedications, updatePrescription } from './api';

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

describe('professional/api — suggestions de médicaments (#212)', () => {
  beforeEach(() => rpc.mockReset());

  it('suggestMedications : appelle la fonction de la base avec le préfixe et garde l’ordre reçu', async () => {
    rpc.mockResolvedValue({
      data: [
        {
          id: 'a',
          latin_name: 'Alpha',
          active_ingredient: 'alphaine',
          french_name: null,
          validated: true,
          my_usage: 3,
          global_usage: 9,
        },
        {
          id: 'b',
          latin_name: 'Alphabet',
          active_ingredient: null,
          french_name: null,
          validated: false,
          my_usage: 0,
          global_usage: 0,
        },
      ],
      error: null,
    });
    expect(await suggestMedications('al')).toEqual([
      { id: 'a', latinName: 'Alpha', activeIngredient: 'alphaine', validated: true },
      { id: 'b', latinName: 'Alphabet', activeIngredient: null, validated: false },
    ]);
    expect(rpc).toHaveBeenCalledWith('suggest_medications', { p_prefix: 'al', p_max: 8 });
  });

  it('suggestMedications : une erreur de la base remonte (le champ reste libre côté écran)', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    await expect(suggestMedications('al')).rejects.toThrow();
  });

  it('proposeMedication : renvoie l’identifiant ; erreur ou réponse vide : exception', async () => {
    rpc.mockResolvedValueOnce({ data: 'cand-1', error: null });
    expect(await proposeMedication('Nouveaumed')).toBe('cand-1');
    expect(rpc).toHaveBeenCalledWith('propose_medication', { p_name: 'Nouveaumed' });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'nom invalide' } });
    await expect(proposeMedication('x')).rejects.toThrow();
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(proposeMedication('x')).rejects.toThrow();
  });

  it('écriture : le lien du glossaire n’est envoyé que s’il est fourni (null compris)', async () => {
    calls.length = 0;
    await updatePrescription('rx1', { ...input(''), glossary_id: 'g1' });
    expect((calls[0]![1][0] as Record<string, unknown>).glossary_id).toBe('g1');
    calls.length = 0;
    await updatePrescription('rx1', { ...input(''), glossary_id: null });
    expect((calls[0]![1][0] as Record<string, unknown>).glossary_id).toBeNull();
    calls.length = 0;
    await updatePrescription('rx1', input(''));
    expect('glossary_id' in (calls[0]![1][0] as Record<string, unknown>)).toBe(false);
  });
});
