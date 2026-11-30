// Import des mesures depuis les magasins de santé du téléphone (#124 Health Connect, #148 Apple Santé) : interface
// commune, indépendante de la plateforme, et conversion pure en lignes `health_measurements`.
// Seulement des types du registre (measurement_types) ; un type inconnu du registre est ignoré et compté, jamais une
// erreur. Rien n'est lu sans le consentement explicite de la personne (écran d'information, puis autorisations).

export type HealthSource = 'health_connect' | 'health_kit';

/** Types que l'import sait lire (codes standard de measurement_types, 0016). */
export const IMPORTABLE_TYPES = [
  'heart_rate',
  'blood_pressure',
  'blood_glucose',
  'oxygen_saturation',
  'body_temperature',
  'body_weight',
] as const;
export type ImportableType = (typeof IMPORTABLE_TYPES)[number];

export interface StoreStatus {
  available: boolean;
  /** android_version : Health Connect intégré seulement à partir d'Android 14 */
  reason?: string;
  /** types dont la lecture est autorisée (sur iOS, un refus est indiscernable d'une absence de données : #148) */
  granted: string[];
}

/** Mesure telle que rendue par l'adaptateur natif. */
export interface StoreRecord {
  type: string;
  /** identifiant stable chez le magasin de santé */
  id: string;
  /** application d'origine (paquet) */
  origin: string;
  time: string;
  value1: number;
  value2?: number | null;
  unit: string;
}

export interface HealthStoreAdapter {
  source: HealthSource;
  status(): Promise<StoreStatus>;
  requestAccess(types: ImportableType[]): Promise<StoreStatus>;
  readSince(since: Date, types: ImportableType[]): Promise<StoreRecord[]>;
  /** Ouvre l'écran du système où la personne retire ses autorisations. */
  openSettings(): Promise<void>;
}

export interface ImportRow {
  kind: string;
  value_1: number;
  value_2: number | null;
  unit: string;
  measured_at: string;
  source: HealthSource;
  source_ref: string;
}

export interface KnownType {
  code: string;
  valueCount: 1 | 2;
  units: string[];
}

export interface ConversionReport {
  rows: ImportRow[];
  unknownType: number;
  invalid: number;
  duplicates: number;
}

/** Référence stable (≤ 200 caractères, contrainte de la base) : application d'origine + identifiant du magasin. */
export const sourceRef = (r: StoreRecord) => `${r.origin}:${r.id}`.slice(0, 200);

const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;

/**
 * Conversion des mesures lues en lignes à enregistrer. Écarte : type absent du registre, unité non prévue par le type,
 * nombre de valeurs incohérent, valeur non positive ou non finie, date invalide ou dans le futur (tolérance de
 * 5 minutes, comme la base), et ce qui est déjà enregistré (`existing`, références de la même source).
 */
export function toRows(
  records: StoreRecord[],
  source: HealthSource,
  types: KnownType[],
  existing: Set<string>,
  now = new Date(),
): ConversionReport {
  const byCode = new Map(types.map((t) => [t.code, t]));
  const seen = new Set(existing);
  const report: ConversionReport = { rows: [], unknownType: 0, invalid: 0, duplicates: 0 };
  for (const r of records) {
    const t = byCode.get(r.type);
    if (!t) {
      report.unknownType += 1;
      continue;
    }
    const at = new Date(r.time);
    const v2 = r.value2 ?? null;
    const valid =
      !Number.isNaN(at.getTime()) &&
      at.getTime() <= now.getTime() + 5 * 60_000 &&
      Number.isFinite(r.value1) &&
      r.value1 > 0 &&
      t.units.includes(r.unit) &&
      (t.valueCount === 2) === (v2 !== null) &&
      (v2 === null || (Number.isFinite(v2) && v2 > 0));
    if (!valid) {
      report.invalid += 1;
      continue;
    }
    const ref = sourceRef(r);
    if (seen.has(ref)) {
      report.duplicates += 1;
      continue;
    }
    seen.add(ref);
    report.rows.push({
      kind: r.type,
      value_1: round(r.value1, 2),
      value_2: v2 === null ? null : round(v2, 2),
      unit: r.unit,
      measured_at: at.toISOString(),
      source,
      source_ref: ref,
    });
  }
  return report;
}

// ---------- Réglage, gardé sur le téléphone ----------
const KEY = 'croncare.healthImport';

export interface ImportSettings {
  enabled: boolean;
  types: ImportableType[];
  /** dernière synchronisation réussie (ISO) */
  lastSync: string | null;
}

/** Première synchronisation : 30 jours en arrière au plus (pas d'historique ancien sans décision, #124). */
export const FIRST_SYNC_DAYS = 30;

export function readImportSettings(): ImportSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<ImportSettings> | null;
    const types = (raw?.types ?? []).filter((t): t is ImportableType =>
      (IMPORTABLE_TYPES as readonly string[]).includes(t),
    );
    return { enabled: raw?.enabled === true, types, lastSync: raw?.lastSync ?? null };
  } catch {
    return { enabled: false, types: [], lastSync: null };
  }
}

export function saveImportSettings(s: ImportSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // stockage indisponible : le réglage ne survivra pas au redémarrage
  }
}

/** Début de la lecture : dernière synchronisation (moins 1 h de marge), ou 30 jours au premier passage. */
export function readStart(settings: ImportSettings, now = new Date()): Date {
  if (settings.lastSync) return new Date(new Date(settings.lastSync).getTime() - 3600_000);
  return new Date(now.getTime() - FIRST_SYNC_DAYS * 24 * 3600_000);
}
