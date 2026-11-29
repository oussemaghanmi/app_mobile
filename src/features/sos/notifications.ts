// Notification locale d'une alerte SOS hors connexion (#139) : la personne sait que l'alerte attend le réseau, puis
// qu'elle est partie, même si elle a quitté l'écran SOS. Application installée seulement ; sans autorisation de
// notification, rien n'est demandé ici (l'écran affiche déjà l'état).
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

/** Identifiant réservé (int32), exclu de l'annulation des rappels de médicaments. */
export const SOS_NOTIFICATION_ID = 2_000_000_102;

export type SosNotificationKind = 'queued' | 'sent';

export async function notifySos(texts: { title: string; body: string }): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const { display } = await LocalNotifications.checkPermissions();
  if (display !== 'granted') return;
  // Même identifiant : « envoyée » remplace « en attente ».
  await LocalNotifications.schedule({
    notifications: [{ id: SOS_NOTIFICATION_ID, title: texts.title, body: texts.body }],
  });
}
