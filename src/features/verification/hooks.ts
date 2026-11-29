// Réponse à « Allez-vous bien ? » (#120) : « Oui » acquitte ; « Non » acquitte, ouvre un événement sos et prévient
// le cercle (send-alert) ; l'écran ouvre aussi le numéroteur avec le 190.
import { useCallback, useEffect, useState } from 'react';
import { sendAlert } from '@/features/alertes/api';
import * as api from './api';

export type CheckinState =
  | { phase: 'loading' }
  | { phase: 'none' }
  | { phase: 'pending'; id: string }
  | { phase: 'answered'; ok: boolean; alertSent: boolean }
  | { phase: 'error' };

export function useCheckinAnswer() {
  const [state, setState] = useState<CheckinState>({ phase: 'loading' });

  const load = useCallback(async () => {
    try {
      const c = await api.currentCheckin();
      setState(c ? { phase: 'pending', id: c.id } : { phase: 'none' });
    } catch {
      setState({ phase: 'error' });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const answer = useCallback(
    async (ok: boolean) => {
      if (state.phase !== 'pending') return;
      try {
        const eventId = await api.answerCheckin(state.id, ok);
        let alertSent = false;
        if (!ok && eventId) {
          alertSent = await sendAlert(eventId).then(
            () => true,
            () => false,
          );
        }
        setState({ phase: 'answered', ok, alertSent });
      } catch {
        setState({ phase: 'error' });
      }
    },
    [state],
  );

  return { state, answer, reload: load };
}
