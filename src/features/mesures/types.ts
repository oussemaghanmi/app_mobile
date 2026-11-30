// Mesures de santé saisies par la personne (#122, migrations 0015 et 0016) : types extensibles en base.
export interface MeasurementType {
  code: string;
  valueCount: 1 | 2;
  units: string[];
  /** Libellé d'un type PERSONNALISÉ ; nul pour un type standard (traduit côté application). */
  label: string | null;
  custom: boolean;
}

export interface Measurement {
  id: string;
  kind: string;
  value1: number;
  value2: number | null;
  unit: string;
  measuredAt: string;
  source: string;
}

export interface NewMeasurement {
  kind: string;
  value1: number;
  value2: number | null;
  unit: string;
  measuredAt: string;
}
