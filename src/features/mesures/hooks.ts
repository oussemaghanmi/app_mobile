import { useAsync } from '@/lib/useAsync';
import * as api from './api';

export const useTypes = () => useAsync(() => api.listTypes(), []);
export const useMeasurements = () => useAsync(() => api.listMeasurements(), []);
