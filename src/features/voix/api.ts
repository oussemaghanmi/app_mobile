// Accès à Supabase pour « Dites votre journée » (#197) : la fonction d'extraction, la liste des prises du jour, et
// l'enregistrement de ce que la personne a confirmé. Jamais le journal privé : aucune fonction ici n'y touche.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';
import { fetchIntakesBetween, markIntakeTaken } from '@/features/medicaments/api';
import { saveMood } from '@/features/home/api';
import { toError, toResult } from './result';
import { MAX_INTAKES } from './draft';
import type { ExtractResult, SaveOp, TodayIntake } from './types';

/** Heure « HH:MM » à Tunis, la même que celle des rappels. */
const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-FR', {
    timeZone: 'Africa/Tunis',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

/** Prises d'aujourd'hui pas encore cochées (au plus 12, limite de la fonction) : seules ces prises peuvent être proposées. */
export async function fetchTodayIntakes(now = new Date()): Promise<TodayIntake[]> {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const rows = await fetchIntakesBetween(start, end);
  return rows
    .filter((i) => i.status === 'pending' && i.prescriptions)
    .slice(0, MAX_INTAKES)
    .map((i) => ({ id: i.id, medication: i.prescriptions!.medication, time: hhmm(i.scheduled_at) }));
}

/**
 * Envoie la phrase à la fonction `extract-day` : le texte, la langue et les prises du jour (identifiant, médicament, heure),
 * rien d'autre. La fonction n'enregistre RIEN ; la phrase n'est conservée nulle part.
 */
export async function extractDay(text: string, lang: string, intakes: TodayIntake[]): Promise<ExtractResult> {
  const { data, error } = await supabase.functions.invoke('extract-day', { body: { lang, text, intakes } });
  if (error) {
    if (error instanceof FunctionsHttpError) return toError(await error.context.json().catch(() => null));
    return { kind: 'error', reason: 'network' };
  }
  return toResult(data);
}

/** Exécute UNE opération confirmée (RLS : seulement les données de la personne connectée). */
export async function executeOp(op: SaveOp, patientId: string): Promise<void> {
  if (op.kind === 'symptom')
    unwrap(
      await supabase
        .from('symptom_logs')
        .insert({ patient_id: patientId, pain_level: op.pain, stools_per_day: op.stools, notes: op.notes }),
    );
  else if (op.kind === 'mood') await saveMood(patientId, op.mood);
  else if (op.status === 'taken') await markIntakeTaken(op.id);
  else unwrap(await supabase.from('medication_intakes').update({ status: 'skipped' }).eq('id', op.id));
}
