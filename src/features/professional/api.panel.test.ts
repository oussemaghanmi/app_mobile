// Tableau de bord soignant : les lectures groupées ne touchent jamais le journal privé et ne demandent jamais le
// centre des zones (ADR-0026) ; « pris en compte » deux fois n'est pas une erreur.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tables: string[] = [];
const selects: Record<string, string> = {};
const insertError = vi.hoisted(() => ({ value: null as null | { message: string; code: string } }));

function chainFor(table: string) {
  const chain: Record<string, unknown> = {};
  for (const m of ['in', 'eq', 'neq', 'gte', 'lte', 'lt', 'order', 'limit']) chain[m] = () => chain;
  chain.select = (cols: string) => {
    selects[table] = cols;
    return chain;
  };
  chain.insert = () => Promise.resolve({ data: null, error: insertError.value });
  (chain as { then: unknown }).then = (res: (v: unknown) => unknown) =>
    Promise.resolve({ data: [], error: null }).then(res);
  return chain;
}
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      tables.push(table);
      return chainFor(table);
    },
  },
}));

import { ackAlert, fetchPanel } from './api';

beforeEach(() => {
  tables.length = 0;
  insertError.value = null;
});

describe('professional/api — tableau de bord', () => {
  it('aucun patient : aucune requête', async () => {
    await fetchPanel([]);
    expect(tables).toEqual([]);
  });

  it('jamais le journal privé, jamais les coordonnées des zones ni les positions', async () => {
    await fetchPanel(['p1', 'p2']);
    expect(tables).not.toContain('private_journal');
    expect(tables).not.toContain('live_locations');
    expect(selects.safe_zones).toBe('patient_id, status');
    expect(selects.safe_zones).not.toMatch(/center|lat|lng/);
  });

  it('« pris en compte » déjà donné (clé en double) : pas d’erreur ; autre erreur : remontée', async () => {
    insertError.value = { message: 'duplicate key', code: '23505' };
    await expect(ackAlert('e1')).resolves.toBeUndefined();
    insertError.value = { message: 'denied', code: '42501' };
    await expect(ackAlert('e1')).rejects.toThrow();
  });
});
