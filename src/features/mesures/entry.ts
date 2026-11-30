// Validation de la saisie d'une mesure (#122) : TECHNIQUE seulement (nombre, champ requis, valeur positive, unité du
// type, date non future). Aucune mise en garde fondée sur la valeur : contenu médical, règle 7 de CLAUDE.md.
import type { MeasurementType, NewMeasurement } from './types';

export type EntryError =
  'required' | 'not_number' | 'not_positive' | 'unit_required' | 'future' | 'date_invalid';
export type EntryField = 'value1' | 'value2' | 'unit' | 'measuredAt';

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const STANDARD_TYPES = [
  'heart_rate',
  'blood_pressure',
  'blood_glucose',
  'oxygen_saturation',
  'body_temperature',
  'body_weight',
];

/**
 * Nombre positif ou nul saisi par la personne : virgule ou point, chiffres arabes orientaux acceptés. Limite technique
 * (7 chiffres entiers, 4 décimales), sans rapport avec une valeur « normale ». Renvoie null si ce n'est pas un nombre.
 */
export function parseValue(text: string): number | null {
  const s = text
    .trim()
    .replace(/[٠-٩]/g, (c) => String(ARABIC_INDIC.indexOf(c)))
    .replace(/[٫,]/g, '.');
  return /^\d{1,7}(\.\d{1,4})?$/.test(s) ? Number(s) : null;
}

function checkValue(text: string): { error: EntryError } | { value: number } {
  if (!text.trim()) return { error: 'required' };
  const value = parseValue(text);
  if (value === null) return { error: 'not_number' };
  if (value <= 0) return { error: 'not_positive' };
  return { value };
}

export interface EntryInput {
  type: MeasurementType;
  value1: string;
  value2: string;
  unit: string;
  /** Valeur d'un champ `datetime-local` (« AAAA-MM-JJThh:mm », heure du téléphone). */
  measuredAt: string;
}

export function validateEntry(
  input: EntryInput,
  now: Date,
): { errors: Partial<Record<EntryField, EntryError>>; value?: NewMeasurement } {
  const errors: Partial<Record<EntryField, EntryError>> = {};
  const { type } = input;

  const v1 = checkValue(input.value1);
  if ('error' in v1) errors.value1 = v1.error;
  let value2: number | null = null;
  if (type.valueCount === 2) {
    const v2 = checkValue(input.value2);
    if ('error' in v2) errors.value2 = v2.error;
    else value2 = v2.value;
  }

  // Une seule unité : prise d'office. Plusieurs : à CHOISIR (aucun défaut silencieux, jamais de conversion).
  const unit = type.units.length === 1 ? type.units[0] : type.units.find((u) => u === input.unit);
  if (!unit) errors.unit = 'unit_required';

  const when = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(input.measuredAt) ? new Date(input.measuredAt) : null;
  if (!when || Number.isNaN(when.getTime())) errors.measuredAt = 'date_invalid';
  else if (when.getTime() > now.getTime()) errors.measuredAt = 'future';

  if (Object.keys(errors).length > 0 || 'error' in v1 || !unit || !when) return { errors };
  return {
    errors,
    value: { kind: type.code, value1: v1.value, value2, unit, measuredAt: when.toISOString() },
  };
}

/** Libellé d'un type : clé de traduction pour un type standard, texte de la base pour un type personnalisé. */
export function typeLabelKey(type: MeasurementType): { key: string } | { text: string } {
  if (type.custom) return { text: type.label ?? type.code };
  return STANDARD_TYPES.includes(type.code) ? { key: `measures.types.${type.code}` } : { text: type.code };
}

/** Valeur d'un champ `datetime-local` pour un instant, en heure du téléphone. */
export function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Sources de mesure connues de l'interface (clés `measures.sources.*`) ; une autre source s'affiche telle quelle. */
export const KNOWN_SOURCES = [
  'manual',
  'health_connect',
  'health_kit',
  'ble',
  'screen_scan',
  'file_import',
  'cloud_vendor',
];
