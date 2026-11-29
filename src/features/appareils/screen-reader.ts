// Lecture de l'écran d'un appareil (#136, ADR-0017) : logique pure, appliquée au TEXTE que la reconnaissance de texte
// du téléphone extrait de la photo (aucune image n'est envoyée ni conservée). Elle propose une valeur, ne
// l'enregistre jamais : buildScreenMeasurement() exige la confirmation explicite de la personne.
//
// Les bornes ci-dessous sont des plages TECHNIQUES d'affichage des appareils, pour rejeter une lecture aberrante
// (chiffre manqué, date lue comme une valeur). Ce ne sont pas des seuils médicaux et rien n'est interprété.

export type ScreenKind =
  | 'blood_pressure'
  | 'heart_rate'
  | 'blood_glucose'
  | 'oxygen_saturation'
  | 'body_temperature'
  | 'body_weight';

interface Range {
  unit: string;
  min: number;
  max: number;
}

const RANGES: Record<ScreenKind, Range[]> = {
  blood_pressure: [{ unit: 'mmHg', min: 20, max: 300 }],
  heart_rate: [{ unit: 'bpm', min: 20, max: 300 }],
  blood_glucose: [
    { unit: 'mg/dL', min: 10, max: 1000 },
    { unit: 'mmol/L', min: 0.5, max: 55 },
  ],
  oxygen_saturation: [{ unit: '%', min: 50, max: 100 }],
  body_temperature: [
    { unit: '°C', min: 30, max: 45 },
    { unit: '°F', min: 86, max: 113 },
  ],
  body_weight: [
    { unit: 'kg', min: 1, max: 500 },
    { unit: 'lb', min: 2, max: 1100 },
  ],
};

export type ScreenReading =
  | { status: 'ok'; kind: ScreenKind; values: number[]; unit: string }
  | { status: 'ambiguous'; kind: ScreenKind; candidates: number[] }
  | { status: 'unreadable'; kind: ScreenKind };

/** Confusions fréquentes de la reconnaissance de texte sur des chiffres à sept segments. */
const SEVEN_SEGMENT: Record<string, string> = {
  O: '0',
  o: '0',
  D: '0',
  I: '1',
  l: '1',
  '|': '1',
  S: '5',
  B: '8',
  Z: '2',
};

/** Corrige les lettres prises pour des chiffres, seulement au contact d'un autre chiffre. */
export function normalizeDigits(text: string): string {
  return text
    .replace(/[OoDIl|SBZ](?=\d)|(?<=\d)[OoDIl|SBZ]/g, (c) => SEVEN_SEGMENT[c] ?? c)
    .replace(/(\d),(\d)/g, '$1.$2');
}

/** Retire ce qui ressemble à une heure ou à une date, souvent affichées à côté de la mesure. */
function withoutTimeAndDate(text: string): string {
  return text
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' ');
}

const numbersIn = (text: string) => [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

function detectUnit(kind: ScreenKind, text: string): string {
  const t = text.toLowerCase();
  switch (kind) {
    case 'blood_glucose':
      return /mmol/.test(t) ? 'mmol/L' : 'mg/dL';
    case 'body_temperature':
      return /°\s*f|\bf\b/.test(t) ? '°F' : '°C';
    case 'body_weight':
      return /\blbs?\b/.test(t) ? 'lb' : 'kg';
    default:
      return RANGES[kind][0].unit;
  }
}

const inRange = (kind: ScreenKind, unit: string, v: number) => {
  const r = RANGES[kind].find((x) => x.unit === unit)!;
  return v >= r.min && v <= r.max;
};

function readBloodPressure(text: string): ScreenReading {
  const kind = 'blood_pressure';
  const ok = (sys: number, dia: number) =>
    inRange(kind, 'mmHg', sys) &&
    inRange(kind, 'mmHg', dia) &&
    sys > dia &&
    Number.isInteger(sys) &&
    Number.isInteger(dia);
  // « 120/80 »
  const slash = [...text.matchAll(/(\d{2,3})\s*\/\s*(\d{2,3})/g)].map((m) => [Number(m[1]), Number(m[2])]);
  if (slash.length === 1 && ok(slash[0][0], slash[0][1]))
    return { status: 'ok', kind, values: slash[0], unit: 'mmHg' };
  // Étiquettes SYS / DIA
  const sys = text.match(/SYS\D{0,12}(\d{2,3})/i);
  const dia = text.match(/DIA\D{0,12}(\d{2,3})/i);
  if (sys && dia && ok(Number(sys[1]), Number(dia[1])))
    return { status: 'ok', kind, values: [Number(sys[1]), Number(dia[1])], unit: 'mmHg' };
  // Sinon : deux nombres dans l'ordre de lecture (systolique au-dessus), un troisième éventuel étant le pouls
  const nums = numbersIn(withoutTimeAndDate(text)).filter((n) => inRange(kind, 'mmHg', n));
  if (nums.length >= 2 && nums.length <= 3 && ok(nums[0], nums[1]))
    return { status: 'ok', kind, values: [nums[0], nums[1]], unit: 'mmHg' };
  return nums.length === 0 ? { status: 'unreadable', kind } : { status: 'ambiguous', kind, candidates: nums };
}

/** Propose une valeur à partir du texte reconnu sur l'écran. Plusieurs candidats : reprendre la photo. */
export function readScreen(rawText: string, kind: ScreenKind): ScreenReading {
  const text = normalizeDigits(rawText);
  if (kind === 'blood_pressure') return readBloodPressure(text);
  const unit = detectUnit(kind, text);
  const candidates = [...new Set(numbersIn(withoutTimeAndDate(text)).filter((n) => inRange(kind, unit, n)))];
  if (candidates.length === 1) return { status: 'ok', kind, values: candidates, unit };
  return candidates.length === 0 ? { status: 'unreadable', kind } : { status: 'ambiguous', kind, candidates };
}

export interface ScreenConfirmation {
  /** La personne a vu la valeur en grand et appuyé sur « Confirmer » (ou l'a corrigée). */
  confirmed: true;
  values: number[];
  unit: string;
  measuredAt: Date;
}

export interface ScreenMeasurementInsert {
  kind: ScreenKind;
  value_1: number;
  value_2: number | null;
  unit: string;
  measured_at: string;
  source: 'screen_scan';
}

/**
 * Ligne à insérer dans health_measurements. Refuse toute valeur non confirmée ou incohérente : jamais
 * d'enregistrement automatique d'une lecture.
 */
export function buildScreenMeasurement(
  kind: ScreenKind,
  confirmation: ScreenConfirmation,
): ScreenMeasurementInsert {
  if (confirmation?.confirmed !== true) throw new Error('screen_scan : confirmation obligatoire');
  const expected = kind === 'blood_pressure' ? 2 : 1;
  const { values, unit } = confirmation;
  if (values.length !== expected || !values.every((v) => Number.isFinite(v) && v > 0))
    throw new Error('screen_scan : valeurs incomplètes');
  if (!RANGES[kind].some((r) => r.unit === unit))
    throw new Error('screen_scan : unité inconnue pour ce type');
  return {
    kind,
    value_1: values[0],
    value_2: expected === 2 ? values[1] : null,
    unit,
    measured_at: confirmation.measuredAt.toISOString(),
    source: 'screen_scan',
  };
}
