// Couche d'accès des alertes (#116).
import { describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const invoke = vi.fn();
const eq = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => ({ delete: () => ({ eq: (...a: unknown[]) => eq(...a) }) }),
  },
}));

import { forgetDeviceToken, registerDeviceToken, sendAlert } from './api';

describe('alertes/api', () => {
  it('enregistre le jeton push avec sa plateforme', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await registerDeviceToken('tok', 'ios');
    expect(rpc).toHaveBeenCalledWith('register_device_token', { p_token: 'tok', p_platform: 'ios' });
  });

  it('oublie le jeton du téléphone', async () => {
    eq.mockResolvedValueOnce({ data: null, error: null });
    await forgetDeviceToken('tok');
    expect(eq).toHaveBeenCalledWith('token', 'tok');
  });

  it('diffuse une alerte et renvoie le bilan', async () => {
    invoke.mockResolvedValueOnce({ data: { sent: 2, failed: 0, removed: 0 }, error: null });
    await expect(sendAlert('e1')).resolves.toEqual({ sent: 2, failed: 0, removed: 0 });
    expect(invoke).toHaveBeenCalledWith('send-alert', { body: { event_id: 'e1' } });
  });

  it("remonte le code d'erreur de la fonction", async () => {
    invoke.mockResolvedValueOnce({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429 }),
      },
    });
    await expect(sendAlert('e1')).rejects.toMatchObject({ message: 'rate_limited' });
  });
});
