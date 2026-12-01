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
import { eveningId, followUpId, FOLLOWUPS_CHANGED, reminderId } from './followups';
import {
  cancelAllReminders,
  cancelReminder,
  notificationBudget,
  replacePlannedNotifications,
} from './notifications';

const text = () => ({ title: 't', body: 'b' });
const texts = { reminder: text, followUp: text, evening: text, taken: 'Pris', later: 'Pas encore' };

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

describe('rappel du soir (natif)', () => {
  it('cancelAllReminders annule aussi les rappels du soir, mais jamais « Allez-vous bien ? », le SOS ni les zones', async () => {
    ln.pending = [
      { id: reminderId('a') },
      { id: eveningId(0) },
      { id: eveningId(5) },
      { id: 2_000_000_001 },
      { id: 2_000_000_101 },
      { id: 2_000_000_102 },
      { id: 2_000_000_103 },
    ];
    await cancelAllReminders();
    expect(ln.cancel).toHaveBeenCalledWith({
      notifications: [{ id: reminderId('a') }, { id: eveningId(0) }, { id: eveningId(5) }],
    });
  });
  it('le rappel du soir est programmé avec un texte générique : ni médicament, ni dosage, ni boutons', async () => {
    const when = new Date(Date.now() + 3600_000);
    const evening = vi.fn(() => ({
      title: 'Prises du jour',
      body: 'Il reste des prises à cocher aujourd’hui.',
    }));
    await replacePlannedNotifications(
      [{ id: eveningId(0), kind: 'evening', intakeId: '', at: when, medication: '', dosage: '' }],
      { ...texts, evening },
    );
    const [arg] = ln.schedule.mock.calls[0] as unknown as [
      {
        notifications: {
          id: number;
          title: string;
          body: string;
          actionTypeId?: string;
          extra: Record<string, unknown>;
        }[];
      },
    ];
    const n = arg.notifications[0];
    expect(n).toMatchObject({
      id: eveningId(0),
      title: 'Prises du jour',
      body: 'Il reste des prises à cocher aujourd’hui.',
    });
    expect(n.actionTypeId).toBeUndefined();
    expect(n.extra).toMatchObject({ kind: 'evening', intakeId: '', medication: '', dosage: '' });
    expect(ln.registerActionTypes).not.toHaveBeenCalled(); // pas de bouton : pas de type d'action à enregistrer
  });
  it('cocher une prise demande de reprogrammer (le rappel du soir d’un jour tout coché disparaît)', async () => {
    const seen = vi.fn();
    window.addEventListener(FOLLOWUPS_CHANGED, seen);
    await cancelReminder('a');
    window.removeEventListener(FOLLOWUPS_CHANGED, seen);
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
