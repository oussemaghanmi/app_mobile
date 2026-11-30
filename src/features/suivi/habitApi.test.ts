import { describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { fetchHabitChanges } from './api';

describe('fetchHabitChanges', () => {
  it('appelle my_habit_changes (calcul dans la base, rien d’autre)', async () => {
    rpc.mockResolvedValueOnce({ data: [{ variable: 'pain' }], error: null });
    await expect(fetchHabitChanges()).resolves.toEqual([{ variable: 'pain' }]);
    expect(rpc).toHaveBeenCalledWith('my_habit_changes');
  });
  it('liste vide si la base ne renvoie rien', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(fetchHabitChanges()).resolves.toEqual([]);
  });
});
