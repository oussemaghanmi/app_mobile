import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { registerActionType } from '@/lib/notificationActions';
import {
  followUpId,
  FOLLOWUPS_CHANGED,
  isEveningId,
  isFollowUpId,
  isReservedId,
  reminderId,
  type PlannedNotification,
} from './followups';

export interface Reminder {
  /** Identifiant de la prise (uuid). */
  intakeId: string;
  at: Date;
  title: string;
  body: string;
}

export type ReminderPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

/** Les rappels locaux n'existent que dans l'application native (Android / iOS). */
export const remindersSupported = () => Capacitor.isNativePlatform();

/** Identifiant de notification du rappel d'une prise (int32 positif stable, plage des rappels, voir followups.ts). */
export const notificationId = reminderId;

/**
 * iOS garde au plus 64 notifications programmées par application (réponse d'un ingénieur Apple sur les forums ; page
 * de documentation non trouvée). On en laisse 2 aux notifications réservées (« Allez-vous bien ? », marge). Aucun
 * plafond n'est appliqué sur Android (non vérifié qu'il en existe un équivalent).
 */
export const IOS_NOTIFICATION_BUDGET = 62;
export const notificationBudget = () => (Capacitor.getPlatform() === 'ios' ? IOS_NOTIFICATION_BUDGET : null);

export const FOLLOWUP_ACTION_TYPE = 'croncare-followup';
export type FollowUpAction = 'taken' | 'later' | 'open';

export async function checkPermission(): Promise<ReminderPermission> {
  if (!remindersSupported()) return 'unsupported';
  const { display } = await LocalNotifications.checkPermissions();
  return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt';
}

export async function requestPermission(): Promise<ReminderPermission> {
  if (!remindersSupported()) return 'unsupported';
  const { display } = await LocalNotifications.requestPermissions();
  return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt';
}

/**
 * Annule tous les rappels et suivis programmés. Jamais les notifications réservées : « Allez-vous bien ? » (#120),
 * SOS (#139), sortie de zone (#119).
 */
export async function cancelAllReminders(): Promise<void> {
  if (!remindersSupported()) return;
  const { notifications } = await LocalNotifications.getPending();
  // Les rappels du soir ont des identifiants réservés (voir followups.ts) mais ne sont pas des notifications de sécurité.
  const reminders = notifications.filter((n) => !isReservedId(n.id) || isEveningId(n.id));
  if (reminders.length) {
    await LocalNotifications.cancel({ notifications: reminders.map((n) => ({ id: n.id })) });
  }
}

export interface ReminderTexts {
  reminder: (n: PlannedNotification) => { title: string; body: string };
  followUp: (n: PlannedNotification) => { title: string; body: string };
  /** Rappel du soir : texte générique, sans nom de médicament (écran verrouillé), sans consigne. */
  evening: (n: PlannedNotification) => { title: string; body: string };
  taken: string;
  later: string;
}

/**
 * Remplace l'ensemble des rappels et suivis programmés par `planned` (déjà filtrés et ordonnés, followups.ts).
 * Renvoie le nombre de notifications programmées, ou -1 si non disponible / non autorisé.
 */
export async function replacePlannedNotifications(
  planned: PlannedNotification[],
  texts: ReminderTexts,
): Promise<number> {
  if (!remindersSupported()) return -1;
  if ((await checkPermission()) !== 'granted') return -1;
  await cancelAllReminders();
  if (!planned.length) return 0;
  if (planned.some((p) => p.kind === 'followup')) {
    await registerActionType({
      id: FOLLOWUP_ACTION_TYPE,
      actions: [
        // Les deux boutons ouvrent l'application : la prise doit atteindre le serveur avec la session (ADR-0021).
        { id: 'taken', title: texts.taken, foreground: true },
        { id: 'later', title: texts.later, foreground: true },
      ],
    });
  }
  await LocalNotifications.schedule({ notifications: planned.map((p) => toNotification(p, texts)) });
  return planned.length;
}

function toNotification(
  p: PlannedNotification,
  texts: Pick<ReminderTexts, 'reminder' | 'followUp' | 'evening'>,
) {
  const { title, body } =
    p.kind === 'followup' ? texts.followUp(p) : p.kind === 'evening' ? texts.evening(p) : texts.reminder(p);
  return {
    id: p.id,
    title,
    body,
    schedule: { at: p.at, allowWhileIdle: true },
    ...(p.kind === 'followup' ? { actionTypeId: FOLLOWUP_ACTION_TYPE } : {}),
    extra: {
      intakeId: p.intakeId,
      kind: p.kind,
      attempt: p.attempt ?? 0,
      medication: p.medication,
      dosage: p.dosage,
    },
  };
}

/** Programme un seul suivi (« Pas encore »). */
export async function scheduleFollowUp(
  p: PlannedNotification,
  texts: Pick<ReminderTexts, 'reminder' | 'followUp' | 'evening'>,
): Promise<void> {
  if (!remindersSupported()) return;
  await LocalNotifications.schedule({ notifications: [toNotification(p, texts)] });
}

/**
 * Annule le rappel ET le suivi d'une prise (après « Pris » ou « Ignorée »), puis demande de reprogrammer : le rappel du
 * soir d'un jour dont tout est coché doit disparaître. À appeler APRÈS l'enregistrement de la prise.
 */
export async function cancelReminder(intakeId: string): Promise<void> {
  if (!remindersSupported()) return;
  await LocalNotifications.cancel({
    notifications: [{ id: reminderId(intakeId) }, { id: followUpId(intakeId) }],
  });
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(FOLLOWUPS_CHANGED));
}

export interface FollowUpEvent {
  action: FollowUpAction;
  intakeId: string;
  attempt: number;
  medication: string;
  dosage: string;
}

/** Réponse depuis un suivi : « Pris », « Pas encore », ou simple appui. */
export function onFollowUpAction(handler: (e: FollowUpEvent) => void): () => void {
  if (!remindersSupported()) return () => {};
  const listener = LocalNotifications.addListener(
    'localNotificationActionPerformed',
    ({ actionId, notification }) => {
      if (!isFollowUpId(notification.id)) return;
      const extra = (notification.extra ?? {}) as Partial<FollowUpEvent> & { intakeId?: string };
      if (!extra.intakeId) return;
      handler({
        action: actionId === 'taken' ? 'taken' : actionId === 'later' ? 'later' : 'open',
        intakeId: extra.intakeId,
        attempt: Number(extra.attempt) || 1,
        medication: extra.medication ?? '',
        dosage: extra.dosage ?? '',
      });
    },
  );
  return () => void listener.then((l) => l.remove());
}
