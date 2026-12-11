import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FunctionsHttpError } from '@supabase/supabase-js';

const { invoke, from, saveMood, fetchIntakesBetween, markIntakeTaken } = vi.hoisted(() => ({
  invoke: vi.fn(),
  from: vi.fn(),
  saveMood: vi.fn(),
  fetchIntakesBetween: vi.fn(),
  markIntakeTaken: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke }, from } }));
vi.mock('@/features/home/api', () => ({ saveMood }));
vi.mock('@/features/medicaments/api', () => ({ fetchIntakesBetween, markIntakeTaken }));

import { executeOp, extractDay, fetchTodayIntakes } from './api';

const tables: string[] = [];
const chain = (result: { data: unknown; error: unknown } = { data: null, error: null }) => {
  const calls: Array<[string, unknown[]]> = [];
  const c: Record<string, unknown> = {};
  for (const m of ['insert', 'update', 'eq']) c[m] = (...a: unknown[]) => (calls.push([m, a]), c);
  (c as { then: unknown }).then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
  return { c, calls };
};

beforeEach(() => {
  [invoke, from, saveMood, fetchIntakesBetween, markIntakeTaken].forEach((f) => f.mockReset());
  tables.length = 0;
});

describe('extractDay', () => {
  it('n’envoie que la langue, la phrase et les prises (identifiant, médicament, heure)', async () => {
    invoke.mockResolvedValue({ data: { empty: true, fields: {} }, error: null });
    const intakes = [{ id: 'i1', medication: 'Exemplium', time: '08:00' }];
    expect(await extractDay('Douleur 5', 'fr', intakes)).toEqual({ kind: 'empty' });
    expect(invoke).toHaveBeenCalledWith('extract-day', { body: { lang: 'fr', text: 'Douleur 5', intakes } });
  });
  it('erreur HTTP : raison tirée du corps ; autre erreur : réseau', async () => {
    invoke.mockResolvedValueOnce({
      data: null,
      error: new FunctionsHttpError(new Response(JSON.stringify({ error: 'daily_limit' }), { status: 429 })),
    });
    expect(await extractDay('x', 'fr', [])).toEqual({ kind: 'error', reason: 'daily_limit' });
    invoke.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    expect(await extractDay('x', 'fr', [])).toEqual({ kind: 'error', reason: 'network' });
  });
});

describe('fetchTodayIntakes', () => {
  const row = (
    id: string,
    status: string,
    at: string,
    rx: object | null = { medication: 'Exemplium', dosage: '1' },
  ) => ({
    id,
    status,
    scheduled_at: at,
    prescriptions: rx,
  });
  it('seulement les prises pas encore cochées, avec nom et heure de Tunis ; jamais le dosage', async () => {
    fetchIntakesBetween.mockResolvedValue([
      row('a', 'pending', '2026-11-30T07:00:00Z'),
      row('b', 'taken', '2026-11-30T08:00:00Z'),
      row('c', 'pending', '2026-11-30T19:00:00Z'),
      row('d', 'pending', '2026-11-30T19:00:00Z', null),
    ]);
    const out = await fetchTodayIntakes(new Date('2026-11-30T12:00:00Z'));
    expect(out).toEqual([
      { id: 'a', medication: 'Exemplium', time: '08:00' },
      { id: 'c', medication: 'Exemplium', time: '20:00' },
    ]);
    expect(JSON.stringify(out)).not.toContain('dosage');
  });
  it('au plus 12 prises (limite de la fonction)', async () => {
    fetchIntakesBetween.mockResolvedValue(
      Array.from({ length: 15 }, (_, i) => row(`i${i}`, 'pending', '2026-11-30T07:00:00Z')),
    );
    expect(await fetchTodayIntakes()).toHaveLength(12);
  });
});

describe('executeOp : seulement symptom_logs, mood (via home/api) et medication_intakes', () => {
  it('relevé de symptômes : douleur, selles et notes nullables', async () => {
    const { c, calls } = chain();
    from.mockImplementation((t: string) => (tables.push(t), c));
    await executeOp({ kind: 'symptom', pain: 5, stools: null, notes: null }, 'p1');
    expect(tables).toEqual(['symptom_logs']);
    expect(calls[0]).toEqual([
      'insert',
      [{ patient_id: 'p1', pain_level: 5, stools_per_day: null, notes: null }],
    ]);
  });
  it('humeur : par la fonction existante du jour', async () => {
    await executeOp({ kind: 'mood', mood: 4 }, 'p1');
    expect(saveMood).toHaveBeenCalledWith('p1', 4);
    expect(from).not.toHaveBeenCalled();
  });
  it('prise prise : fonction existante ; prise oubliée : statut « skipped » sur cette prise seulement', async () => {
    await executeOp({ kind: 'intake', id: 'i1', status: 'taken' }, 'p1');
    expect(markIntakeTaken).toHaveBeenCalledWith('i1');
    const { c, calls } = chain();
    from.mockImplementation((t: string) => (tables.push(t), c));
    await executeOp({ kind: 'intake', id: 'i2', status: 'skipped' }, 'p1');
    expect(tables).toEqual(['medication_intakes']);
    expect(calls).toEqual([
      ['update', [{ status: 'skipped' }]],
      ['eq', ['id', 'i2']],
    ]);
  });
  it('une erreur de la base remonte', async () => {
    const { c } = chain({ data: null, error: { message: 'boom' } });
    from.mockReturnValue(c);
    await expect(executeOp({ kind: 'symptom', pain: 1, stools: null, notes: null }, 'p1')).rejects.toThrow();
  });
  it('jamais le journal privé', async () => {
    const { c } = chain();
    from.mockImplementation((t: string) => (tables.push(t), c));
    for (const op of [
      { kind: 'symptom', pain: 1, stools: 1, notes: 'x' },
      { kind: 'intake', id: 'i', status: 'skipped' },
    ] as const)
      await executeOp(op, 'p1');
    expect(tables.every((t) => t !== 'private_journal')).toBe(true);
  });
});
