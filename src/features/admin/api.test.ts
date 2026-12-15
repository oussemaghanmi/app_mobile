// Couche d'accès de l'administration (ADR-0032) : appels RPC manage_* et erreur « se retirer soi-même ».
import { describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { changeRole, fetchIsAdmin, listUsers, setAdmin } from './api';

describe('admin/api', () => {
  it('is_admin renvoie un booléen', async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    await expect(fetchIsAdmin()).resolves.toBe(true);
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(fetchIsAdmin()).resolves.toBe(false);
  });

  it('liste les comptes avec le filtre', async () => {
    rpc.mockResolvedValueOnce({ data: [{ id: 'u1' }], error: null });
    await expect(listUsers('ahmed')).resolves.toEqual([{ id: 'u1' }]);
    expect(rpc).toHaveBeenCalledWith('manage_list_users', { p_search: 'ahmed' });
  });

  it('change le rôle et propage l’erreur de la base', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await changeRole('u1', 'nurse');
    expect(rpc).toHaveBeenCalledWith('manage_change_role', { p_user: 'u1', p_role: 'nurse' });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'admin_only', code: '42501' } });
    await expect(changeRole('u1', 'doctor')).rejects.toMatchObject({ code: '42501' });
  });

  it('garde le code admin_cannot_remove_self', async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'P0001: admin_cannot_remove_self', code: 'P0001' },
    });
    await expect(setAdmin('me', false)).rejects.toMatchObject({ message: 'admin_cannot_remove_self' });
  });
});
