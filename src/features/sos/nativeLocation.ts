// Position pendant une alerte SOS sur Android (#139) : service d'avant-plan natif (SosLocationPlugin), qui garde le
// suivi actif écran verrouillé avec une notification permanente. Démarré seulement après la confirmation de la
// personne, application visible : aucune position en arrière-plan. iOS : #147 (la vue web reste utilisée).
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { roundPosition, webLocationProvider, type LocationError, type LocationProvider } from './location';

export interface SosNotificationTexts {
  title: string;
  body: string;
  channelName: string;
}

interface NativePosition {
  lat: number;
  lng: number;
  accuracy?: number;
}

interface SosLocationPlugin {
  start(options: SosNotificationTexts): Promise<void>;
  stop(): Promise<void>;
  addListener(event: 'position', cb: (p: NativePosition) => void): Promise<PluginListenerHandle>;
  addListener(event: 'error', cb: (e: { code: string }) => void): Promise<PluginListenerHandle>;
}

const SosLocation = registerPlugin<SosLocationPlugin>('SosLocation');

const toError = (code: unknown): LocationError => (code === 'denied' ? 'denied' : 'unavailable');

export function nativeLocationProvider(
  texts: SosNotificationTexts,
  plugin: SosLocationPlugin = SosLocation,
): LocationProvider {
  return {
    start(onPosition, onError) {
      let stopped = false;
      const handles: PluginListenerHandle[] = [];
      const cleanup = () => {
        for (const h of handles.splice(0)) void h.remove();
      };
      void (async () => {
        try {
          handles.push(
            await plugin.addListener('position', (p) =>
              onPosition(roundPosition(p.lat, p.lng, p.accuracy ?? null)),
            ),
            await plugin.addListener('error', (e) => {
              cleanup();
              onError(toError(e.code));
            }),
          );
          if (stopped) return cleanup();
          await plugin.start(texts);
          // Arrêt demandé pendant le démarrage : on coupe aussitôt le service.
          if (stopped) await plugin.stop();
        } catch (e) {
          cleanup();
          if (!stopped)
            onError(toError((e as { code?: string; message?: string }).code ?? (e as Error).message));
        }
      })();
      return () => {
        stopped = true;
        cleanup();
        void plugin.stop().catch(() => undefined);
      };
    },
  };
}

/** Android installé : service natif ; ailleurs (web, iPhone pour l'instant) : géolocalisation de la vue web. */
export function defaultLocationProvider(texts: SosNotificationTexts): LocationProvider {
  return Capacitor.getPlatform() === 'android' ? nativeLocationProvider(texts) : webLocationProvider;
}
