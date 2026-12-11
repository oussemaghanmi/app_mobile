// Notifications push des alertes (#116) : Android seulement, autorisation, canal, jeton enregistré.
import { describe, expect, it, vi, beforeEach } from 'vitest';

const platform = vi.hoisted(() => ({ value: 'android' }));
const listeners = vi.hoisted(() => new Map<string, (arg: unknown) => unknown>());
const plugin = vi.hoisted(() => ({
  checkPermissions: vi.fn(),
  requestPermissions: vi.fn(),
  createChannel: vi.fn(),
  register: vi.fn(),
  removeAllListeners: vi.fn(),
  addListener: vi.fn((name: string, cb: (arg: unknown) => unknown) => {
    listeners.set(name, cb);
    return Promise.resolve({ remove: vi.fn() });
  }),
}));
const registerDeviceToken = vi.hoisted(() => vi.fn());
const forgetDeviceToken = vi.hoisted(() => vi.fn());

vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => platform.value } }));
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: plugin }));
vi.mock('./api', () => ({ registerDeviceToken, forgetDeviceToken }));

import { ALERT_CHANNEL_ID, enablePushAlerts, forgetPushToken, resumePushAlerts } from './push';

describe('alertes/push', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listeners.clear();
    platform.value = 'android';
    plugin.removeAllListeners.mockResolvedValue(undefined);
    plugin.createChannel.mockResolvedValue(undefined);
    registerDeviceToken.mockResolvedValue(undefined);
    plugin.register.mockImplementation(async () => {
      queueMicrotask(() => void listeners.get('registration')?.({ value: 'jeton-fcm' }));
    });
  });

  it("web et iPhone : non pris en charge, rien n'est demandé", async () => {
    for (const p of ['web', 'ios']) {
      platform.value = p;
      expect(await enablePushAlerts('Alertes')).toBe('unsupported');
    }
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
  });

  it('autorisation refusée : aucun enregistrement', async () => {
    plugin.requestPermissions.mockResolvedValue({ receive: 'denied' });
    expect(await enablePushAlerts('Alertes')).toBe('denied');
    expect(plugin.register).not.toHaveBeenCalled();
  });

  it('autorisation donnée : canal « alerts » prioritaire, jeton envoyé à la base', async () => {
    plugin.requestPermissions.mockResolvedValue({ receive: 'granted' });
    expect(await enablePushAlerts('Alertes')).toBe('enabled');
    expect(plugin.createChannel).toHaveBeenCalledWith(
      expect.objectContaining({ id: ALERT_CHANNEL_ID, importance: 5 }),
    );
    expect(registerDeviceToken).toHaveBeenCalledWith('jeton-fcm', 'android');
  });

  it("erreur d'enregistrement (sans google-services.json) : erreur annoncée", async () => {
    plugin.requestPermissions.mockResolvedValue({ receive: 'granted' });
    plugin.register.mockImplementation(async () => {
      queueMicrotask(() => void listeners.get('registrationError')?.({ error: 'no firebase' }));
    });
    expect(await enablePushAlerts('Alertes')).toBe('error');
    expect(registerDeviceToken).not.toHaveBeenCalled();
  });

  it("au démarrage : rien n'est demandé si l'autorisation n'est pas déjà donnée", async () => {
    plugin.checkPermissions.mockResolvedValue({ receive: 'prompt' });
    expect(await resumePushAlerts('Alertes')).toBeNull();
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
    plugin.checkPermissions.mockResolvedValue({ receive: 'granted' });
    expect(await resumePushAlerts('Alertes')).toBe('enabled');
  });

  it('déconnexion : le jeton enregistré par ce téléphone est retiré, une seule fois', async () => {
    plugin.requestPermissions.mockResolvedValue({ receive: 'granted' });
    forgetDeviceToken.mockResolvedValue(undefined);
    await enablePushAlerts('Alertes');
    await forgetPushToken();
    expect(forgetDeviceToken).toHaveBeenCalledWith('jeton-fcm');
    await forgetPushToken();
    expect(forgetDeviceToken).toHaveBeenCalledTimes(1);
  });
});
