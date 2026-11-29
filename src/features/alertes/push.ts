// Notifications push des alertes (#116) : autorisation, canal Android « alerts », enregistrement du jeton.
// Android seulement pour l'instant : sur iPhone, Capacitor fournit un jeton APNs que l'envoi par FCM ne sait pas
// utiliser ; le chemin iOS (APNs, compte Apple) relève de #146 et #144. Sans google-services.json (#110), Android
// renvoie une erreur d'enregistrement, annoncée comme telle.
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { registerDeviceToken } from './api';

export type PushStatus = 'granted' | 'denied' | 'prompt' | 'unsupported';
export type PushResult = 'enabled' | 'denied' | 'unsupported' | 'error';

/** Canal des alertes de sécurité ; son identifiant est celui que send-alert envoie (android.notification.channel_id). */
export const ALERT_CHANNEL_ID = 'alerts';
const REGISTRATION_TIMEOUT_MS = 15_000;

export const pushSupported = () => Capacitor.getPlatform() === 'android';

export async function pushPermission(): Promise<PushStatus> {
  if (!pushSupported()) return 'unsupported';
  const { receive } = await PushNotifications.checkPermissions();
  return receive === 'granted' ? 'granted' : receive === 'denied' ? 'denied' : 'prompt';
}

/** Enregistre le téléphone et attend le jeton (ou l'erreur) ; le jeton est envoyé à la base. */
async function registerToken(channelName: string): Promise<PushResult> {
  await PushNotifications.createChannel({
    id: ALERT_CHANNEL_ID,
    name: channelName,
    importance: 5,
    visibility: 1,
    vibration: true,
  });
  return new Promise<PushResult>((resolve) => {
    let settled = false;
    const finish = (r: PushResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void PushNotifications.removeAllListeners();
      resolve(r);
    };
    const timer = setTimeout(() => finish('error'), REGISTRATION_TIMEOUT_MS);
    void PushNotifications.addListener('registration', async ({ value }) => {
      try {
        await registerDeviceToken(value, 'android');
        finish('enabled');
      } catch {
        finish('error');
      }
    });
    void PushNotifications.addListener('registrationError', () => finish('error'));
    void PushNotifications.register().catch(() => finish('error'));
  });
}

/** Geste de la personne (Paramètres) : demande l'autorisation puis enregistre le téléphone. */
export async function enablePushAlerts(channelName: string): Promise<PushResult> {
  if (!pushSupported()) return 'unsupported';
  const { receive } = await PushNotifications.requestPermissions();
  if (receive !== 'granted') return 'denied';
  return registerToken(channelName);
}

/** Au démarrage : si l'autorisation est déjà donnée, rafraîchit le jeton sans rien demander. */
export async function resumePushAlerts(channelName: string): Promise<PushResult | null> {
  if ((await pushPermission()) !== 'granted') return null;
  return registerToken(channelName);
}
