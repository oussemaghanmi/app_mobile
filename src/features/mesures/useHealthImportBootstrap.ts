import { useEffect } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { currentHealthStore } from './healthStore';
import { syncHealthStore } from './sync';

/** À l'ouverture de l'application, pour un patient qui a activé l'import (#124, #148) : une synchronisation, jamais en arrière-plan. */
export function useHealthImportBootstrap() {
  const { profile } = useAuth();
  const patientId = profile?.role === 'patient' ? profile.id : undefined;
  useEffect(() => {
    const store = currentHealthStore();
    if (!patientId || !store) return;
    void syncHealthStore(store).catch(() => undefined);
  }, [patientId]);
}
