// Accès à la fonction d'explication et à la base documentaire (#201) : seul fichier de la fonctionnalité qui appelle Supabase.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { toTunisDate } from '@/lib/dates';
import { toError, toResult } from './result';
import type { ExplainResult, Treatment } from './types';

/**
 * Pose une question sur UN traitement de la personne. Envoie seulement la langue, la question, l'identifiant de la
 * prescription et, pour une ancienne version, son numéro : la fonction relit tout le reste en base (JWT de la personne).
 * La question et la réponse ne sont conservées nulle part.
 */
export async function askExplanation(t: Treatment, question: string, lang: string): Promise<ExplainResult> {
  const { data, error } = await supabase.functions.invoke('explain-treatment', {
    body: {
      lang,
      question,
      prescription_id: t.prescriptionId,
      ...(t.version !== null ? { version: t.version } : {}),
    },
  });
  if (error) {
    if (error instanceof FunctionsHttpError) return toError(await error.context.json().catch(() => null));
    return { kind: 'error', reason: 'network' };
  }
  return toResult(data);
}

/**
 * Pour chaque traitement : existe-t-il une notice validée ? Même règle de date que la fonction (ancienne version : date
 * de sa mise en vigueur ; sinon aujourd'hui, à Tunis). Une erreur de lecture vaut « inconnu » (null), jamais « absente ».
 */
export async function noticeAvailability(treatments: Treatment[]): Promise<Record<string, boolean | null>> {
  const today = toTunisDate(new Date());
  const entries = await Promise.all(
    treatments.map(async (t): Promise<[string, boolean | null]> => {
      const { data, error } = await supabase.rpc('document_for', {
        p_medication: t.medication,
        p_at: t.validFrom ? toTunisDate(new Date(t.validFrom)) : today,
        p_language: 'fr',
      });
      return [t.key, error ? null : (data?.length ?? 0) > 0];
    }),
  );
  return Object.fromEntries(entries);
}
