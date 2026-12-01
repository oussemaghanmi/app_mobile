// Consentement par fonction, vérifié par le SERVEUR avant tout appel au modèle (0034, ADR-0014, ADR-0022) : l'interrupteur
// de l'application n'est qu'une commodité, le refus ne dépend pas de lui. Lecture avec le JWT de la personne (RLS : sa ligne).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0';

export type ConsentFeature = 'day_extraction' | 'treatment_explanation';

/**
 * 'granted' seulement si une ligne active existe ; pas de ligne ou état éteint : 'refused' ; erreur de lecture :
 * 'unavailable' (on ne suppose JAMAIS un consentement qu'on n'a pas pu lire).
 */
export async function consentStatus(
  supabase: SupabaseClient,
  userId: string,
  feature: ConsentFeature,
): Promise<'granted' | 'refused' | 'unavailable'> {
  try {
    const { data, error } = await supabase
      .from('feature_consents')
      .select('enabled')
      .eq('patient_id', userId)
      .eq('feature', feature)
      .limit(1);
    if (error) return 'unavailable';
    return data?.[0]?.enabled === true ? 'granted' : 'refused';
  } catch {
    return 'unavailable';
  }
}
