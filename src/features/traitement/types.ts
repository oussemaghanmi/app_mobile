// « Mon traitement expliqué » (#201, ADR-0022, ADR-0025) : types de l'écran et de la réponse de la fonction explain-treatment.

/** Un traitement affiché : en cours, arrêté, ou ancienne version d'une prescription modifiée (#208). */
export interface Treatment {
  /** Identifiant d'écran stable : `<prescription>` ou `<prescription>.v<version>`. */
  key: string;
  prescriptionId: string;
  /** Numéro de version archivée ; null pour la prescription telle qu'elle est aujourd'hui. */
  version: number | null;
  medication: string;
  dosage: string;
  timesOfDay: string[];
  startDate: string;
  endDate: string | null;
  kind: 'current' | 'stopped' | 'older';
  /** Pour une ancienne version : date (ISO) à partir de laquelle elle était en vigueur. */
  validFrom: string | null;
}

export interface TreatmentLists {
  current: Treatment[];
  past: Treatment[];
}

export interface ExplainedPoint {
  passage_id: string;
  section: string;
  quote: string;
  explanation: string;
}

export interface NoticeInfo {
  title: string;
  version: number;
  documentDate: string;
  /** false : version la plus proche, pas celle de la date de l'ordonnance. */
  isExact: boolean;
  source: string;
  sourceUrl: string | null;
  validatedBy: string | null;
  validatedAt: string | null;
}

export type ExplainError =
  'daily_limit' | 'not_configured' | 'consent_required' | 'busy' | 'network' | 'not_found' | 'unknown';

export type ExplainResult =
  | {
      kind: 'answer';
      points: ExplainedPoint[];
      displayName: string;
      /** Date de l'ordonnance (AAAA-MM-JJ) pour une ancienne version ; null sinon. */
      oldDate: string | null;
      notice: NoticeInfo;
      remaining: number;
    }
  | { kind: 'not_found' | 'ask_doctor' | 'alert' }
  | { kind: 'error'; reason: ExplainError };
