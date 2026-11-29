// Notification quotidienne « Allez-vous bien ? » (#120, ADR-0016) : notification locale répétée chaque jour à
// l'heure choisie (reportée après la plage de silence), avec deux boutons. Le SERVEUR ouvre la vérification à la même
// heure (0025) : la notification ne fait qu'inviter à répondre. Heure du téléphone : si le téléphone n'est pas à
// l'heure de Tunis, notification et serveur peuvent être décalés (à dire dans les réglages si besoin).
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { inQuietWindow, parseTime } from './schedule';

/** Identifiant réservé (int32), exclu de l'annulation des rappels de médicaments. */
export const CHECKIN_NOTIFICATION_ID = 2_000_000_001;
export const CHECKIN_ACTION_TYPE = 'croncare-checkin';
export type CheckinAction = 'ok' | 'help' | 'open';

export const checkinNotificationsSupported = () => Capacitor.isNativePlatform();

export interface CheckinTexts {
  title: string;
  body: string;
  ok: string;
  help: string;
}

/** Minute du jour de la notification (heure choisie, reportée à la fin de la plage de silence). */
export function checkinMinute(
  checkTime: string,
  quietStart?: string | null,
  quietEnd?: string | null,
): number | null {
  const check = parseTime(checkTime);
  if (check === null) return null;
  const qs = parseTime(quietStart);
  const qe = parseTime(quietEnd);
  return inQuietWindow(check, qs, qe) ? qe! : check;
}

export async function cancelCheckinNotification(): Promise<void> {
  if (!checkinNotificationsSupported()) return;
  await LocalNotifications.cancel({ notifications: [{ id: CHECKIN_NOTIFICATION_ID }] });
}

/** Programme (ou reprogramme) la notification quotidienne ; renvoie false si l'autorisation manque. */
export async function scheduleCheckinNotification(
  settings: { checkTime: string; quietStart?: string | null; quietEnd?: string | null },
  texts: CheckinTexts,
): Promise<boolean> {
  if (!checkinNotificationsSupported()) return false;
  const minute = checkinMinute(settings.checkTime, settings.quietStart, settings.quietEnd);
  if (minute === null) return false;
  const { display } = await LocalNotifications.requestPermissions();
  if (display !== 'granted') return false;
  await LocalNotifications.registerActionTypes({
    types: [
      {
        id: CHECKIN_ACTION_TYPE,
        actions: [
          // Les deux boutons ouvrent l'application : la réponse doit atteindre le serveur (hors application, le code
          // de l'application ne s'exécute pas de façon fiable).
          { id: 'ok', title: texts.ok, foreground: true },
          { id: 'help', title: texts.help, foreground: true },
        ],
      },
    ],
  });
  await cancelCheckinNotification();
  await LocalNotifications.schedule({
    notifications: [
      {
        id: CHECKIN_NOTIFICATION_ID,
        title: texts.title,
        body: texts.body,
        actionTypeId: CHECKIN_ACTION_TYPE,
        schedule: { on: { hour: Math.floor(minute / 60), minute: minute % 60 }, allowWhileIdle: true },
        extra: { kind: 'checkin' },
      },
    ],
  });
  return true;
}

/** Réponse depuis la notification : « ok », « help », ou simple appui (« open »). */
export function onCheckinAction(handler: (action: CheckinAction) => void): () => void {
  if (!checkinNotificationsSupported()) return () => {};
  const listener = LocalNotifications.addListener(
    'localNotificationActionPerformed',
    ({ actionId, notification }) => {
      if (notification.id !== CHECKIN_NOTIFICATION_ID) return;
      handler(actionId === 'ok' ? 'ok' : actionId === 'help' ? 'help' : 'open');
    },
  );
  return () => void listener.then((l) => l.remove());
}
