import { useAsync } from '@/lib/useAsync';
import * as api from './api';

export const useExperiments = () => useAsync(() => api.listExperiments(), []);
export const useExperiment = (id: string) => useAsync(() => api.getExperiment(id), [id]);
/** Le résultat n'est demandé qu'une fois l'expérience commencée. */
export const useExperimentResult = (id: string, started: boolean, version: number) =>
  useAsync(() => (started ? api.experimentResult(id) : Promise.resolve(null)), [id, started, version]);
