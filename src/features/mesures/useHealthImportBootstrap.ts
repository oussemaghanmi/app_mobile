import { useEffect } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { healthConnectAdapter, healthConnectSupported } from './healthConnect';
import { syncHealthStore } from './sync';

/** À l'ouverture de l'application, pour un patient qui a activé l'import (#124) : une synchronisation, jamais en arrière-plan. */
export function useHealthImportBootstrap() {
  const { profile } = useAuth();
  const patientId = profile?.role === 'patient' ? profile.id : undefined;
  useEffect(() => {
    if (!patientId || !healthConnectSupported()) return;
    void syncHealthStore(healthConnectAdapter).catch(() => undefined);
  }, [patientId]);
}
