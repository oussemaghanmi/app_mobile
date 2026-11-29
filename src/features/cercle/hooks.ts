import { useAsync } from '@/lib/useAsync';
import * as api from './api';

export const useCircle = () => useAsync(() => api.listCircle(), []);
export const usePendingInvitations = () => useAsync(() => api.listPendingInvitations(), []);
