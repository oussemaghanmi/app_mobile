// Import depuis le magasin de santé du téléphone (#124) : interface COMMUNE aux plateformes (Health Connect sur Android,
// Apple Santé sur iOS : #148) et conversion pure des enregistrements en lignes de `health_measurements`.
// Aucune interprétation des valeurs (règle 7) : seules des vérifications techniques (type du registre, unité permise,
// nombre de valeurs, date). Une ligne qui ne passe pas est ignorée et comptée, jamais une erreur.
import type { MeasurementType } from './types';

export type HealthStoreSource = 'health_connect' | 'health_kit';

/** Types que l'application sait lire dans un magasin de santé (codes du registre `measurement_types`). */
export const STORE_TYPES = [
  'heart_rate',
  'blood_pressure',
  'blood_glucose',
  'oxygen_saturation',
  'body_temperature',
  'body_weight',
] as const;

export type StoreAvailability =
  /** Utilisable. */
  | 'available'
  /** Magasin absent ou à mettre à jour (Android 13 et avant : application Health Connect à installer). */
  | 'not_installed'
  /** Plateforme sans magasin pris en charge (web, version d'Android trop ancienne). */
  | 'unsupported';

/** Enregistrement lu dans le magasin, déjà dans l'unité que le magasin fournit (aucune conversion ici). */
export interface HealthStoreRecord {
  /** Code du registre (`heart_rate`…), ou autre code si le magasin renvoie un type inconnu du registre. */
  type: string;
  /** Identifiant stable dans le magasin (enregistrement, et rang de l'échantillon pour une série). */
  id: string;
  value1: number;
  value2?: number | null;
  unit: string;
  /** Instant de la mesure (ISO 8601). */
  time: string;
}

export interface HealthStoreAdapter {
  readonly source: HealthStoreSource;
  /**
   * Faux sur iOS : Apple ne dit pas si la lecture a été refusée (un refus ressemble à une absence de données).
   * L'écran ne peut alors pas annoncer « refusé », seulement « aucune donnée ».
   */
  readonly denialVisible: boolean;
  availability(): Promise<StoreAvailability>;
  /** Demande la lecture de ces types (fenêtre du système) ; renvoie les types accordés. */
  requestAccess(types: readonly string[]): Promise<string[]>;
  /** Types déjà accordés, sans rien demander. */
  grantedTypes(types: readonly string[]): Promise<string[]>;
  /** Enregistrements de ces types mesurés dans [since, until). */
  readSince(types: readonly string[], since: Date, until: Date): Promise<HealthStoreRecord[]>;
  /** Retire les autorisations accordées à l'application, quand la plateforme le permet. */
  revoke(): Promise<void>;
  /** Ouvre l'écran du système où la personne gère ces autorisations. */
  openSettings(): Promise<void>;
}

/** Ligne envoyée à `import_health_measurements` (0033). */
export interface ImportRow {
  kind: string;
  value_1: number;
  value_2: number | null;
  unit: string;
  measured_at: string;
  source_ref: string;
}

export type SkipReason = 'unknown_type' | 'unit' | 'value' | 'date' | 'id';

/** Tolérance de la base pour les horloges des appareils (0015). */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
/** Même précision que la saisie manuelle (4 décimales) : évite 36.699999999 venant d'une conversion du magasin. */
const round = (n: number) => Math.round(n * 10000) / 10000;
const valid = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && round(n) > 0;

export function toImportRows(
  records: readonly HealthStoreRecord[],
  types: readonly MeasurementType[],
  now: Date,
): { rows: ImportRow[]; skipped: Partial<Record<SkipReason, number>> } {
  const byCode = new Map(types.filter((t) => !t.custom).map((t) => [t.code, t]));
  const rows: ImportRow[] = [];
  const seen = new Set<string>();
  const skipped: Partial<Record<SkipReason, number>> = {};
  const skip = (r: SkipReason) => {
    skipped[r] = (skipped[r] ?? 0) + 1;
  };

  for (const rec of records) {
    const type = byCode.get(rec.type);
    if (!type) {
      skip('unknown_type');
      continue;
    }
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    if (!id || id.length > 200 || seen.has(id)) {
      skip('id');
      continue;
    }
    if (!type.units.includes(rec.unit)) {
      skip('unit');
      continue;
    }
    const has2 = rec.value2 !== null && rec.value2 !== undefined;
    if (!valid(rec.value1) || (type.valueCount === 2 ? !valid(rec.value2) : has2)) {
      skip('value');
      continue;
    }
    const when = new Date(rec.time);
    if (Number.isNaN(when.getTime()) || when.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
      skip('date');
      continue;
    }
    seen.add(id);
    rows.push({
      kind: type.code,
      value_1: round(rec.value1),
      value_2: type.valueCount === 2 ? round(rec.value2 as number) : null,
      unit: rec.unit,
      measured_at: when.toISOString(),
      source_ref: id,
    });
  }
  return { rows, skipped };
}

/** Lots de taille limitée (500 lignes au plus par appel, 0033). */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Première synchronisation : 30 jours (ce que Health Connect laisse lire sans permission d'historique). */
export const FIRST_SYNC_DAYS = 30;
/** Recouvrement entre deux synchronisations : rattrape les données écrites en retard par l'appareil. */
export const OVERLAP_HOURS = 24;

export function syncWindowStart(lastSyncAt: string | null, now: Date): Date {
  const floor = now.getTime() - FIRST_SYNC_DAYS * 24 * 3600 * 1000;
  if (!lastSyncAt) return new Date(floor);
  const last = new Date(lastSyncAt).getTime();
  if (Number.isNaN(last)) return new Date(floor);
  return new Date(Math.max(floor, last - OVERLAP_HOURS * 3600 * 1000));
}
