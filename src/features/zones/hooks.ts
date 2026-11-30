import { useAsync } from '@/lib/useAsync';
import * as api from './api';

export const useZones = (patientId: string) => useAsync(() => api.listZones(patientId), [patientId]);
export const useCirclePeople = () => useAsync(() => api.listCirclePeople(), []);
