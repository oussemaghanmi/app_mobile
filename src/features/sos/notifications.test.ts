import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = { value: true };
const permission = { value: 'granted' };
const schedule = vi.fn();
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.value } }));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: () => Promise.resolve({ display: permission.value }),
    schedule: (...a: unknown[]) => schedule(...a),
  },
}));

import { notifySos, SOS_NOTIFICATION_ID } from './notifications';

describe('notification SOS hors connexion (#139)', () => {
  beforeEach(() => {
    schedule.mockReset();
    native.value = true;
    permission.value = 'granted';
  });

  it('affiche aussitôt la notification, avec l’identifiant réservé', async () => {
    await notifySos({ title: 'T', body: 'B' });
    expect(schedule).toHaveBeenCalledWith({
      notifications: [{ id: SOS_NOTIFICATION_ID, title: 'T', body: 'B' }],
    });
  });

  it('notifications non autorisées : rien (aucune demande d’autorisation pendant une urgence)', async () => {
    permission.value = 'denied';
    await notifySos({ title: 'T', body: 'B' });
    expect(schedule).not.toHaveBeenCalled();
  });

  it('navigateur : rien', async () => {
    native.value = false;
    await notifySos({ title: 'T', body: 'B' });
    expect(schedule).not.toHaveBeenCalled();
  });
});
