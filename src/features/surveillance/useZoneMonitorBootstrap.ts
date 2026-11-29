import { useEffect } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { refreshMonitoredZones } from './monitor';

/** Après la connexion d'un patient : zones actives recopiées dans le système si la surveillance tourne (#119). */
export function useZoneMonitorBootstrap() {
  const { profile } = useAuth();
  const patientId = profile?.role === 'patient' ? profile.id : undefined;
  useEffect(() => {
    if (!patientId) return;
    void refreshMonitoredZones(patientId).catch(() => undefined);
  }, [patientId]);
}
