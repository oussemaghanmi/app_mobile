// Notification quotidienne « Allez-vous bien ? » (#120) : heure, boutons, et jamais effacée par les rappels.
import { describe, expect, it, vi, beforeEach } from 'vitest';

const ln = vi.hoisted(() => ({
  requestPermissions: vi.fn(),
  registerActionTypes: vi.fn(),
  schedule: vi.fn(),
  cancel: vi.fn(),
  getPending: vi.fn(),
  checkPermissions: vi.fn(),
  addListener: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: ln }));

import {
  CHECKIN_ACTION_TYPE,
  CHECKIN_NOTIFICATION_ID,
  checkinMinute,
  onCheckinAction,
  scheduleCheckinNotification,
} from './notifications';
import { cancelAllReminders } from '@/features/rappels/notifications';

const texts = { title: 'Allez-vous bien ?', body: 'Répondez', ok: 'Oui', help: 'Non' };

describe('vérification quotidienne', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ln.requestPermissions.mockResolvedValue({ display: 'granted' });
  });

  it('heure choisie, reportée à la fin de la plage de silence', () => {
    expect(checkinMinute('09:30')).toBe(570);
    expect(checkinMinute('23:00', '22:00', '07:00')).toBe(420);
    expect(checkinMinute('')).toBeNull();
  });

  it('programme une notification répétée chaque jour, avec les deux boutons', async () => {
    expect(
      await scheduleCheckinNotification(
        { checkTime: '23:00', quietStart: '22:00', quietEnd: '07:00' },
        texts,
      ),
    ).toBe(true);
    expect(ln.registerActionTypes).toHaveBeenCalledWith({
      types: [
        {
          id: CHECKIN_ACTION_TYPE,
          actions: [
            { id: 'ok', title: 'Oui', foreground: true },
            { id: 'help', title: 'Non', foreground: true },
          ],
        },
      ],
    });
    const [{ notifications }] = ln.schedule.mock.calls[0];
    expect(notifications[0]).toMatchObject({
      id: CHECKIN_NOTIFICATION_ID,
      actionTypeId: CHECKIN_ACTION_TYPE,
      schedule: { on: { hour: 7, minute: 0 }, allowWhileIdle: true },
    });
  });

  it("autorisation refusée : rien n'est programmé", async () => {
    ln.requestPermissions.mockResolvedValue({ display: 'denied' });
    expect(await scheduleCheckinNotification({ checkTime: '09:30' }, texts)).toBe(false);
    expect(ln.schedule).not.toHaveBeenCalled();
  });

  it("la replanification des rappels de médicaments n'efface jamais la vérification", async () => {
    ln.getPending.mockResolvedValue({
      notifications: [{ id: 12 }, { id: CHECKIN_NOTIFICATION_ID }, { id: 34 }],
    });
    await cancelAllReminders();
    expect(ln.cancel).toHaveBeenCalledWith({ notifications: [{ id: 12 }, { id: 34 }] });
  });

  it('transmet la réponse choisie depuis la notification', () => {
    let cb!: (e: { actionId: string; notification: { id: number } }) => void;
    ln.addListener.mockImplementation((_n: string, f: typeof cb) => {
      cb = f;
      return Promise.resolve({ remove: vi.fn() });
    });
    const handler = vi.fn();
    onCheckinAction(handler);
    cb({ actionId: 'ok', notification: { id: CHECKIN_NOTIFICATION_ID } });
    cb({ actionId: 'help', notification: { id: CHECKIN_NOTIFICATION_ID } });
    cb({ actionId: 'tap', notification: { id: CHECKIN_NOTIFICATION_ID } });
    cb({ actionId: 'ok', notification: { id: 12 } }); // un rappel de médicament : ignoré
    expect(handler.mock.calls).toEqual([['ok'], ['help'], ['open']]);
  });
});
