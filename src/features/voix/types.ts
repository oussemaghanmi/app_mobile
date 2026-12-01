// « Dites votre journée » (#197, ADR-0022), première tranche : saisie TEXTE (le micro attend l'essai #195). Types de la réponse
// de la fonction extract-day (#196) et du brouillon que la personne relit, corrige puis valide.

export interface Evidence {
  value: number;
  /** Mots de la phrase qui justifient la valeur (copiés par le modèle, revérifiés par la fonction). */
  evidence: string;
}
export interface IntakeEvidence {
  intake_id: string;
  status: 'taken' | 'skipped';
  evidence: string;
}
export interface ExtractFields {
  pain?: Evidence;
  stools?: Evidence;
  mood?: Evidence;
  intakes?: IntakeEvidence[];
}

export type ExtractError =
  'daily_limit' | 'not_configured' | 'consent_required' | 'busy' | 'network' | 'unknown';
export type ExtractResult =
  | { kind: 'proposal'; fields: ExtractFields; remaining: number }
  | { kind: 'empty' }
  | { kind: 'error'; reason: ExtractError };

/** Prise du jour transmise à la fonction : identifiant opaque, nom du médicament, heure. */
export interface TodayIntake {
  id: string;
  medication: string;
  /** « HH:MM » à Tunis */
  time: string;
}

/** Brouillon éditable : un champ absent (`null`) n'est PAS enregistré. */
export interface Draft {
  pain: { value: string; evidence: string } | null;
  stools: { value: string; evidence: string } | null;
  mood: { value: string; evidence: string } | null;
  intakes: { id: string; status: 'taken' | 'skipped'; evidence: string }[];
}

export type SaveOp =
  | { kind: 'symptom'; pain: number | null; stools: number | null; notes: string | null }
  | { kind: 'mood'; mood: number }
  | { kind: 'intake'; id: string; status: 'taken' | 'skipped' };
