// Déroulé d'une alerte SOS (#139, ADR-0014, ADR-0020) : événement, diffusion, partage de position pendant que
// l'application est ouverte, arrêt. Hors ligne : l'alerte est mise en file et envoyée une seule fois au retour du réseau.
import { useCallback, useEffect, useRef, useState } from 'react';
import { enqueue, flush } from '@/lib/offlineQueue';
import * as api from './api';
import { LOCATION_SEND_INTERVAL_MS, type LocationProvider, webLocationProvider } from './location';
import type { SosNotificationKind } from './notifications';

export type SosNotice = 'not_configured' | 'queued' | 'sharing_denied' | 'error';

export type SosState =
  | { phase: 'idle'; notice?: SosNotice | 'stopped' }
  | { phase: 'starting' }
  | { phase: 'queued' }
  | { phase: 'active'; eventId: string; notified: number | null; sharing: boolean; notices: SosNotice[] };

interface QueuedSos {
  shareLocation: boolean;
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;

export function useSos(
  patientId: string,
  location: LocationProvider = webLocationProvider,
  /** Notification locale hors connexion : alerte en attente, puis envoyée (#139). */
  notify: (kind: SosNotificationKind) => void = () => undefined,
) {
  const [state, setState] = useState<SosState>({ phase: 'idle' });
  const stopWatch = useRef<(() => void) | null>(null);
  const lastSent = useRef(0);

  const stopSharing = () => {
    stopWatch.current?.();
    stopWatch.current = null;
  };

  const activate = useCallback(
    async (shareLocation: boolean) => {
      if (shareLocation) await api.setLocationSharing(patientId, true);
      const eventId = await api.openSosEvent();
      const notices: SosNotice[] = [];
      let notified: number | null = null;
      try {
        notified = (await api.sendAlert(eventId)).sent;
      } catch (e) {
        notices.push((e as Error).message === 'not_configured' ? 'not_configured' : 'error');
      }
      setState({ phase: 'active', eventId, notified, sharing: shareLocation, notices });
      if (shareLocation) {
        lastSent.current = 0;
        stopWatch.current = location.start(
          (p) => {
            const now = Date.now();
            if (now - lastSent.current < LOCATION_SEND_INTERVAL_MS) return;
            lastSent.current = now;
            void api.sendPosition(eventId, p).catch(() => undefined);
          },
          () => {
            stopSharing();
            setState((s) =>
              s.phase === 'active' ? { ...s, sharing: false, notices: [...s.notices, 'sharing_denied'] } : s,
            );
          },
        );
      }
    },
    [patientId, location],
  );

  /** Après confirmation explicite de la personne seulement. */
  const start = useCallback(
    async (shareLocation: boolean) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enqueue<QueuedSos>({
          id: newId(),
          kind: 'sos',
          payload: { shareLocation },
          createdAt: new Date().toISOString(),
        });
        setState({ phase: 'queued' });
        notify('queued');
        return;
      }
      setState({ phase: 'starting' });
      try {
        await activate(shareLocation);
      } catch {
        setState({ phase: 'idle', notice: 'error' });
      }
    },
    [activate, notify],
  );

  const stop = useCallback(async () => {
    stopSharing();
    if (state.phase === 'active') {
      try {
        await api.closeEvent(state.eventId);
      } catch {
        // l'événement reste ouvert : la personne peut réessayer
        setState({ ...state, notices: [...state.notices, 'error'] });
        return;
      }
    }
    setState({ phase: 'idle', notice: 'stopped' });
  }, [state]);

  // Retour du réseau : l'alerte en file est envoyée une seule fois.
  useEffect(() => {
    const onOnline = () => {
      void flush<QueuedSos>('sos', async (a) => {
        setState({ phase: 'starting' });
        await activate(a.payload.shareLocation);
        notify('sent');
      });
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [activate, notify]);

  useEffect(() => stopSharing, []);

  return { state, start, stop };
}
