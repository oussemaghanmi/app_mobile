// Couche d'accès des mini-expériences (#175) : contrat de la migration 0024.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<[string, unknown[]]> = [];
let result: { data: unknown; error: { message: string } | null } = { data: null, error: null };
const chain: Record<string, unknown> = {};
for (const m of ['select', 'update', 'delete', 'eq', 'order', 'maybeSingle'])
  chain[m] = (...a: unknown[]) => {
    calls.push([m, a]);
    return chain;
  };
(chain as { then: unknown }).then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => chain, rpc: (...a: unknown[]) => rpc(...a) } }));

import {
  createExperiment,
  deleteExperiment,
  experimentResult,
  getExperiment,
  listExperiments,
  setExperimentStatus,
} from './api';

const row = {
  id: 'e1',
  habit: 'daily_walk',
  outcome: 'pain',
  start_date: '2026-12-01',
  period_days: 7,
  washout_days: 1,
  schedule: ['A', 'B'],
  status: 'active',
  patient_id: 'p1',
  created_at: '2026-11-30T10:00:00Z',
};

beforeEach(() => {
  calls.length = 0;
  rpc.mockReset();
  result = { data: null, error: null };
});

describe('miniexperiences/api', () => {
  it('liste les expériences, la plus récente d’abord', async () => {
    result = { data: [row], error: null };
    const list = await listExperiments();
    expect(list).toEqual([
      {
        id: 'e1',
        habit: 'daily_walk',
        outcome: 'pain',
        startDate: '2026-12-01',
        periodDays: 7,
        washoutDays: 1,
        schedule: ['A', 'B'],
        status: 'active',
      },
    ]);
    expect(calls).toContainEqual(['order', ['created_at', { ascending: false }]]);
  });

  it('lit une expérience par identifiant ; absente : null', async () => {
    result = { data: row, error: null };
    expect((await getExperiment('e1'))?.id).toBe('e1');
    expect(calls).toContainEqual(['eq', ['id', 'e1']]);
    result = { data: null, error: null };
    expect(await getExperiment('zzz')).toBeNull();
  });

  it('crée par la fonction de la base (le calendrier est tiré au hasard côté base)', async () => {
    rpc.mockResolvedValueOnce({ data: row, error: null });
    const e = await createExperiment({
      habit: 'daily_walk',
      outcome: 'pain',
      start: '2026-12-01',
      periodDays: 7,
      blocks: 2,
    });
    expect(rpc).toHaveBeenCalledWith('create_n1_experiment', {
      p_habit: 'daily_walk',
      p_outcome: 'pain',
      p_start: '2026-12-01',
      p_period_days: 7,
      p_blocks: 2,
    });
    expect(e.id).toBe('e1');
  });

  it('le résultat vient de n1_experiment_result ; prob_better absent reste null', async () => {
    rpc.mockResolvedValueOnce({
      data: [
        {
          n_with: 3,
          n_without: 4,
          mean_with: null,
          mean_without: 5.5,
          prob_better: null,
          autocorrelation: 0.2,
          verdict: 'insufficient',
        },
      ],
      error: null,
    });
    await expect(experimentResult('e1')).resolves.toEqual({
      nWith: 3,
      nWithout: 4,
      meanWith: null,
      meanWithout: 5.5,
      probBetter: null,
      autocorrelation: 0.2,
      verdict: 'insufficient',
    });
    expect(rpc).toHaveBeenCalledWith('n1_experiment_result', { p_experiment: 'e1' });
  });

  it('un verdict inconnu est traité comme « insufficient » (jamais afficher ce qu’on ne comprend pas)', async () => {
    rpc.mockResolvedValueOnce({
      data: [
        {
          n_with: 9,
          n_without: 9,
          mean_with: 1,
          mean_without: 2,
          prob_better: 0.99,
          autocorrelation: 0,
          verdict: 'definitely',
        },
      ],
      error: null,
    });
    expect((await experimentResult('e1'))?.verdict).toBe('insufficient');
  });

  it('aucune ligne : null', async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await experimentResult('e1')).toBeNull();
  });

  it('arrête / termine (colonne status seulement) et supprime', async () => {
    await setExperimentStatus('e1', 'stopped');
    expect(calls[0]).toEqual(['update', [{ status: 'stopped' }]]);
    calls.length = 0;
    await deleteExperiment('e1');
    expect(calls[0]?.[0]).toBe('delete');
    expect(calls).toContainEqual(['eq', ['id', 'e1']]);
  });
});
