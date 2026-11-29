import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import * as api from './api';
import { onCheckinAction } from './notifications';

/** Réponse depuis la notification (#120) : « Oui » acquitte aussitôt ; « Non » ou un appui ouvrent l'écran de réponse. */
export function useCheckinActions() {
  const navigate = useNavigate();
  useEffect(
    () =>
      onCheckinAction(async (action) => {
        if (action === 'ok') {
          try {
            const c = await api.currentCheckin();
            if (c) await api.answerCheckin(c.id, true);
          } catch {
            // l'écran de réponse permettra de réessayer
          }
        }
        navigate('/patient/checkin');
      }),
    [navigate],
  );
}
