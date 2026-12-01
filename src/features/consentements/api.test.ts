import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<[string, unknown[]]> = [];
let result: { data: unknown; error: { message: string } | null } = { data: [], error: null };
const chain: Record<string, unknown> = {};
for (const m of ['select', 'eq', 'limit', 'update', 'insert', 'upsert'])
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
import { fetchConsent, saveConsent } from './api';

beforeEach(() => {
  calls.length = 0;
  result = { data: [], error: null };
});

describe('consentements/api', () => {
  it('lit la ligne de la personne pour la fonction demandée', async () => {
    result = { data: [{ enabled: true }], error: null };
    expect(await fetchConsent('p1', 'day_extraction')).toBe(true);
    expect(calls).toContainEqual(['from', ['feature_consents']]);
    expect(calls).toContainEqual(['eq', ['patient_id', 'p1']]);
    expect(calls).toContainEqual(['eq', ['feature', 'day_extraction']]);
  });
  it('aucune ligne : null (jamais donné), distinct de false (retiré)', async () => {
    expect(await fetchConsent('p1', 'day_extraction')).toBeNull();
    result = { data: [{ enabled: false }], error: null };
    expect(await fetchConsent('p1', 'day_extraction')).toBe(false);
  });
  it('ligne existante : mise à jour de `enabled` seulement, sans insertion', async () => {
    result = { data: [{ feature: 'treatment_explanation' }], error: null };
    await saveConsent('p1', 'treatment_explanation', true);
    expect(calls).toContainEqual(['update', [{ enabled: true }]]);
    expect(calls).toContainEqual(['eq', ['patient_id', 'p1']]);
    expect(calls).toContainEqual(['eq', ['feature', 'treatment_explanation']]);
    expect(calls.some((c) => c[0] === 'insert')).toBe(false);
  });
  it('aucune ligne (premier consentement) : insertion', async () => {
    result = { data: [], error: null };
    await saveConsent('p1', 'day_extraction', true);
    expect(calls).toContainEqual([
      'insert',
      [{ patient_id: 'p1', feature: 'day_extraction', enabled: true }],
    ]);
  });
  it('jamais d’upsert (refusé par les droits de colonne) ni de suppression', async () => {
    await saveConsent('p1', 'day_extraction', false);
    expect(calls.some((c) => c[0] === 'upsert' || c[0] === 'delete')).toBe(false);
  });
  it('une erreur de la base remonte', async () => {
    result = { data: null, error: { message: 'boom' } };
    await expect(fetchConsent('p1', 'day_extraction')).rejects.toThrow();
    await expect(saveConsent('p1', 'day_extraction', true)).rejects.toThrow();
  });
});
