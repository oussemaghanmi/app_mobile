import { useEffect } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { flushVoiceQueue } from './queue';

/** À l'ouverture de l'application et au retour de la connexion : rejoue les saisies confirmées hors ligne de CE compte. */
export function useVoiceQueue() {
  const { profile } = useAuth();
  const patientId = profile?.role === 'patient' ? profile.id : undefined;
  useEffect(() => {
    if (!patientId) return;
    const run = () => void flushVoiceQueue(patientId).catch(() => undefined);
    if (typeof navigator === 'undefined' || navigator.onLine !== false) run();
    window.addEventListener('online', run);
    return () => window.removeEventListener('online', run);
  }, [patientId]);
}
