// Programmation native (#204), avec un faux plugin de notifications : annulations et boutons.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ln = vi.hoisted(() => ({
  pending: [] as { id: number }[],
  getPending: vi.fn(async () => ({ notifications: ln.pending })),
  cancel: vi.fn(async () => undefined),
  schedule: vi.fn(async () => undefined),
  checkPermissions: vi.fn(async () => ({ display: 'granted' })),
  registerActionTypes: vi.fn(async () => undefined),
  addListener: vi.fn(async () => ({ remove: vi.fn() })),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' } }));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: ln }));

import { clearActionTypes, registerActionType } from '@/lib/notificationActions';
import { followUpId, reminderId } from './followups';
import {
  cancelAllReminders,
  cancelReminder,
  notificationBudget,
  replacePlannedNotifications,
} from './notifications';

const text = () => ({ title: 't', body: 'b' });
const texts = { reminder: text, followUp: text, taken: 'Pris', later: 'Pas encore' };

beforeEach(() => {
  vi.clearAllMocks();
  ln.pending = [];
  clearActionTypes();
});

describe('annulations (#204)', () => {
  it('« Pris » annule le rappel ET le suivi de la prise', async () => {
    await cancelReminder('a');
    expect(ln.cancel).toHaveBeenCalledWith({
      notifications: [{ id: reminderId('a') }, { id: followUpId('a') }],
    });
  });
  it('cancelAllReminders annule rappels et suivis, jamais « Allez-vous bien ? » ni le SOS', async () => {
    ln.pending = [
      { id: reminderId('a') },
      { id: followUpId('a') },
      { id: 2_000_000_001 },
      { id: 2_000_000_102 },
    ];
    await cancelAllReminders();
    expect(ln.cancel).toHaveBeenCalledWith({
      notifications: [{ id: reminderId('a') }, { id: followUpId('a') }],
    });
  });
});

describe('programmation (#204)', () => {
  it('le suivi porte les boutons « Pris » et « Pas encore » ; le rappel principal n’en a pas', async () => {
    const when = new Date(Date.now() + 3600_000);
    await replacePlannedNotifications(
      [
        {
          id: reminderId('a'),
          kind: 'reminder',
          intakeId: 'a',
          at: when,
          medication: 'MedA',
          dosage: '1 cp',
        },
        {
          id: followUpId('a'),
          kind: 'followup',
          intakeId: 'a',
          at: when,
          medication: 'MedA',
          dosage: '1 cp',
          attempt: 1,
        },
      ],
      texts,
    );
    const [notifs] = ln.schedule.mock.calls[0] as unknown as [{ notifications: { actionTypeId?: string }[] }];
    expect(notifs.notifications[0].actionTypeId).toBeUndefined();
    expect(notifs.notifications[1].actionTypeId).toBe('croncare-followup');
  });
  it('iOS : budget de 62 notifications programmées', () => {
    expect(notificationBudget()).toBe(62);
  });
});

describe('types d’actions partagés', () => {
  it('enregistrer les boutons du suivi garde ceux de « Allez-vous bien ? » (iOS remplace la liste entière)', async () => {
    await registerActionType({ id: 'croncare-checkin', actions: [{ id: 'ok', title: 'Oui' }] });
    await registerActionType({ id: 'croncare-followup', actions: [{ id: 'taken', title: 'Pris' }] });
    const calls = ln.registerActionTypes.mock.calls as unknown as [{ types: { id: string }[] }][];
    const last = calls[calls.length - 1];
    expect(last[0].types.map((t) => t.id).sort()).toEqual(['croncare-checkin', 'croncare-followup']);
  });
});
