import { useEffect } from 'react';
import { todayInTunis } from '@/lib/dates';
import { useAsync } from '@/lib/useAsync';
import * as api from './api';
import { signalsOf, weeklyDecision, type HabitChange } from './habit';
import { habitEnabled, readLastShown, writeLastShown } from './habitPrefs';

/**
 * Signaux à afficher aujourd'hui : aucun si la fonction est éteinte (le calcul n'est alors même pas demandé), si la
 * base ne signale rien, si le calcul échoue, ou si un signal a déjà été montré dans les 7 derniers jours.
 * Le jour où un signal est montré est mémorisé sur l'appareil.
 */
export function useHabitChanges(patientId: string | undefined): HabitChange[] {
  const enabled = patientId !== undefined && habitEnabled(patientId);
  const state = useAsync(
    () => (enabled ? api.fetchHabitChanges() : Promise.resolve([])),
    [patientId, enabled],
  );
  const today = todayInTunis();
  const signals = enabled && !state.error ? signalsOf(state.data ?? []) : [];
  const lastShown = patientId ? readLastShown(patientId) : null;
  const show = signals.length > 0 && weeklyDecision(lastShown, today) === 'show';

  useEffect(() => {
    if (show && patientId && lastShown !== today) writeLastShown(patientId, today);
  }, [show, patientId, lastShown, today]);

  return show ? signals : [];
}
