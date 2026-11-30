import { useAsync } from '@/lib/useAsync';
import { countImported } from '@/features/mesures/api';
import { listDevices } from './api';

export const useDevices = () => useAsync(() => listDevices(), []);
export const useImportedCounts = () => useAsync(() => countImported(), []);
