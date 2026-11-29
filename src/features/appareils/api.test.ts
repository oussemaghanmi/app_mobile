// Couche d'accès des appareils (#137) : appels RPC et erreur unique pour un jeton refusé.
import { describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { createDeviceEnrollment, INVALID_ENROLLMENT, redeemDeviceEnrollment } from './api';

describe('appareils/api', () => {
  it('crée une inscription pour un patient et renvoie le jeton', async () => {
    rpc.mockResolvedValueOnce({ data: 'JETON', error: null });
    await expect(createDeviceEnrollment('p1', 'Tensiomètre', 'ble_standard')).resolves.toBe('JETON');
    expect(rpc).toHaveBeenCalledWith('create_device_enrollment', {
      p_patient: 'p1',
      p_display_name: 'Tensiomètre',
      p_connection: 'ble_standard',
    });
  });

  it('rattache un appareil et renvoie son identifiant', async () => {
    rpc.mockResolvedValueOnce({ data: 'device-1', error: null });
    await expect(redeemDeviceEnrollment('JETON')).resolves.toBe('device-1');
    expect(rpc).toHaveBeenCalledWith('redeem_device_enrollment', { p_token: 'JETON' });
  });

  it('jeton refusé : erreur unique, sans détail technique', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'invalid_enrollment', code: 'P0001' } });
    await expect(redeemDeviceEnrollment('X')).rejects.toMatchObject({
      message: INVALID_ENROLLMENT,
      code: 'P0001',
    });
  });
});
