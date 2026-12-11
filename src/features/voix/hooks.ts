import { useAsync } from '@/lib/useAsync';
import { fetchTodayIntakes } from './api';

export const useTodayIntakes = () => useAsync(() => fetchTodayIntakes(), []);
