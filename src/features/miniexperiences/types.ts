// Mini-expériences (#175, migration 0024) : essais d'une habitude de vie sur soi-même. Jamais un médicament.
export const HABITS = ['sleep_routine', 'daily_walk', 'breathing', 'hydration', 'smoking_stop'] as const;
export const OUTCOMES = ['pain', 'stools', 'mood'] as const;
export type Habit = (typeof HABITS)[number];
export type Outcome = (typeof OUTCOMES)[number];
export type ExperimentStatus = 'active' | 'completed' | 'stopped';
/** « A » = avec l'habitude, « B » = sans (tirage au hasard par la base). */
export type Condition = 'with' | 'without';

export interface Experiment {
  id: string;
  habit: Habit;
  outcome: Outcome;
  startDate: string;
  periodDays: number;
  /** Premiers jours de chaque période écartés du résultat (« lavage »). */
  washoutDays: number;
  schedule: ('A' | 'B')[];
  status: ExperimentStatus;
}

export type Verdict = 'insufficient' | 'little_difference' | 'likely_better' | 'likely_worse';

export interface ExperimentResult {
  nWith: number;
  nWithout: number;
  meanWith: number | null;
  meanWithout: number | null;
  /** Probabilité que les périodes avec l'habitude aient été meilleures ; null quand il manque des saisies. */
  probBetter: number | null;
  autocorrelation: number | null;
  verdict: Verdict;
}

export interface NewExperiment {
  habit: Habit;
  outcome: Outcome;
  start: string;
  periodDays: number;
  blocks: number;
}
