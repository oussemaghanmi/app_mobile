// Consentements par fonction (0034) : lecture et écriture de la ligne de la personne connectée (RLS). Seul fichier de la
// fonctionnalité qui appelle Supabase. La date du dernier changement est posée par la base.
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';

export type Feature = 'day_extraction' | 'treatment_explanation';

/** Consentement enregistré : true / false ; null = aucune ligne (jamais donné). */
export async function fetchConsent(patientId: string, feature: Feature): Promise<boolean | null> {
  const rows = unwrap(
    await supabase
      .from('feature_consents')
      .select('enabled')
      .eq('patient_id', patientId)
      .eq('feature', feature)
      .limit(1),
  );
  return rows && rows.length > 0 ? rows[0].enabled : null;
}

/**
 * Donne ou retire le consentement (une ligne par fonction ; retirer = passer à false, jamais supprimer). Mise à jour d'abord ;
 * si la personne n'a encore aucune ligne, insertion. Pas d'« upsert » : la base n'accorde la mise à jour que de la colonne
 * `enabled` (la date est posée par la base), et un upsert réécrit toutes les colonnes envoyées (vérifié : refusé, 42501).
 */
export async function saveConsent(patientId: string, feature: Feature, enabled: boolean): Promise<void> {
  const updated = unwrap(
    await supabase
      .from('feature_consents')
      .update({ enabled })
      .eq('patient_id', patientId)
      .eq('feature', feature)
      .select('feature'),
  );
  if (updated && updated.length > 0) return;
  unwrap(await supabase.from('feature_consents').insert({ patient_id: patientId, feature, enabled }));
}
