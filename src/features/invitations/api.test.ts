// Couche d'accès des codes d'invitation (ADR-0031) : appels RPC et erreurs métier conservées.
import { describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { createInvitation, redeemInvitation } from './api';

describe('invitations/api', () => {
  it('crée un code et le renvoie', async () => {
    rpc.mockResolvedValueOnce({ data: 'ABCD-EFGH', error: null });
    await expect(createInvitation('nurse', true)).resolves.toBe('ABCD-EFGH');
    expect(rpc).toHaveBeenCalledWith('create_invitation', { p_kind: 'nurse', p_share_patients: true });
  });

  it('utilise un code et renvoie son type', async () => {
    rpc.mockResolvedValueOnce({ data: 'patient', error: null });
    await expect(redeemInvitation('abcd efgh')).resolves.toBe('patient');
    expect(rpc).toHaveBeenCalledWith('redeem_invitation', { p_code: 'abcd efgh' });
  });

  it('garde le code métier de l’erreur, sans le texte technique', async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'P0001: invitation_has_care_team', code: 'P0001' },
    });
    await expect(redeemInvitation('X')).rejects.toMatchObject({
      message: 'invitation_has_care_team',
      code: 'P0001',
    });
  });
});
