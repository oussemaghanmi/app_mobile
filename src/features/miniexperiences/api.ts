// Accès à Supabase pour les mini-expériences (#175) : seul fichier de la fonctionnalité qui appelle la base.
// Le calendrier est tiré au hasard et le résultat calculé par la base ; ici, seulement des appels.
import { supabase } from '@/lib/supabase';
import { ApiError, unwrap } from '@/lib/errors';
import type { Database } from '@/lib/database.types';
import type {
  Experiment,
  ExperimentResult,
  ExperimentStatus,
  Habit,
  NewExperiment,
  Outcome,
  Verdict,
} from './types';

type Row = Database['public']['Tables']['n1_experiments']['Row'];

const toExperiment = (r: Row): Experiment => ({
  id: r.id,
  habit: r.habit as Habit,
  outcome: r.outcome as Outcome,
  startDate: r.start_date,
  periodDays: r.period_days,
  washoutDays: r.washout_days,
  schedule: r.schedule as ('A' | 'B')[],
  status: r.status as ExperimentStatus,
});

export async function listExperiments(): Promise<Experiment[]> {
  const rows = unwrap(
    await supabase.from('n1_experiments').select('*').order('created_at', { ascending: false }),
  );
  return (rows ?? []).map(toExperiment);
}

export async function getExperiment(id: string): Promise<Experiment | null> {
  const row = unwrap(await supabase.from('n1_experiments').select('*').eq('id', id).maybeSingle());
  return row ? toExperiment(row) : null;
}

export async function createExperiment(n: NewExperiment): Promise<Experiment> {
  const row = unwrap(
    await supabase.rpc('create_n1_experiment', {
      p_habit: n.habit,
      p_outcome: n.outcome,
      p_start: n.start,
      p_period_days: n.periodDays,
      p_blocks: n.blocks,
    }),
  );
  if (!row) throw new ApiError('create_n1_experiment : réponse vide');
  return toExperiment(row);
}

const VERDICTS: Verdict[] = ['insufficient', 'little_difference', 'likely_better', 'likely_worse'];

/** Un verdict inconnu est traité comme « pas assez de saisies » : on n'affiche jamais ce qu'on ne comprend pas. */
export async function experimentResult(id: string): Promise<ExperimentResult | null> {
  const rows = unwrap(await supabase.rpc('n1_experiment_result', { p_experiment: id })) ?? [];
  const r = rows[0];
  if (!r) return null;
  // Les types générés disent « number » ; la base renvoie null quand il manque des saisies.
  const num = (v: number | null | undefined) => (v === null || v === undefined ? null : Number(v));
  return {
    nWith: r.n_with,
    nWithout: r.n_without,
    meanWith: num(r.mean_with),
    meanWithout: num(r.mean_without),
    probBetter: num(r.prob_better),
    autocorrelation: num(r.autocorrelation),
    verdict: (VERDICTS as string[]).includes(r.verdict) ? (r.verdict as Verdict) : 'insufficient',
  };
}

export async function setExperimentStatus(
  id: string,
  status: Exclude<ExperimentStatus, 'active'>,
): Promise<void> {
  unwrap(await supabase.from('n1_experiments').update({ status }).eq('id', id));
}

export async function deleteExperiment(id: string): Promise<void> {
  unwrap(await supabase.from('n1_experiments').delete().eq('id', id));
}
