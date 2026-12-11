import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }));

import { deleteMyAccount, exportMyData } from './api';

describe('exportMyData', () => {
  beforeEach(() => rpc.mockReset());

  it('fait un seul appel RPC export_my_data et renvoie son JSON', async () => {
    rpc.mockResolvedValueOnce({ data: { profiles: [] }, error: null });
    await expect(exportMyData()).resolves.toEqual({ profiles: [] });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('export_my_data');
  });

  it('lève une erreur si la base renvoie une erreur (jamais un export vide silencieux)', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'permission denied', code: '42501' } });
    await expect(exportMyData()).rejects.toThrow('permission denied');
  });
});

describe('deleteMyAccount', () => {
  beforeEach(() => rpc.mockReset());

  it('renvoie « deleted » quand la base accepte', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(deleteMyAccount()).resolves.toBe('deleted');
    expect(rpc).toHaveBeenCalledWith('delete_my_account');
  });

  it('reconnaît le refus de la base pour un ancien soignant (caregiver_has_history, P0001)', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'caregiver_has_history', code: 'P0001' } });
    await expect(deleteMyAccount()).resolves.toBe('caregiver_has_history');
  });

  it('toute autre erreur est « failed »', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } });
    await expect(deleteMyAccount()).resolves.toBe('failed');
  });
});
