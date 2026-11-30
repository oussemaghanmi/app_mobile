// Synchronisation du magasin de santé du téléphone (#124) : à l'ouverture de l'écran des mesures et sur demande, jamais
// en arrière-plan. Rien n'est lu sans consentement en base (connexion) ; seuls les types accordés par le système sont
// lus. Les doublons sont écartés par la base (source_ref) : relancer une synchronisation est sans risque.
import * as api from './api';
import {
  STORE_TYPES,
  chunk,
  syncWindowStart,
  toImportRows,
  type HealthStoreAdapter,
  type SkipReason,
} from './health-store';
import type { MeasurementType } from './types';

export type SyncResult =
  | { status: 'no_consent' }
  | { status: 'unavailable' }
  | { status: 'no_permission' }
  | { status: 'done'; read: number; added: number; skipped: Partial<Record<SkipReason, number>> };

const BATCH = 500;

export async function syncHealthStore(
  adapter: HealthStoreAdapter,
  types: readonly MeasurementType[],
  now: Date = new Date(),
): Promise<SyncResult> {
  const connection = await api.getStoreConnection(adapter.source);
  if (!connection) return { status: 'no_consent' };
  if ((await adapter.availability()) !== 'available') return { status: 'unavailable' };

  const granted = await adapter.grantedTypes(STORE_TYPES);
  if (granted.length === 0) return { status: 'no_permission' };

  const records = await adapter.readSince(granted, syncWindowStart(connection.lastSyncAt, now), now);
  const { rows, skipped } = toImportRows(records, types, now);
  if (Object.keys(skipped).length > 0) {
    // Consigné sans aucune valeur de santé : seulement les motifs et leur nombre.
    console.info('[mesures] enregistrements ignorés à l’import', skipped);
  }

  let added = 0;
  // Un appel vide met quand même à jour la date de dernière synchronisation.
  for (const batch of rows.length > 0 ? chunk(rows, BATCH) : [[]]) {
    added += await api.importMeasurements(adapter.source, batch);
  }
  return { status: 'done', read: records.length, added, skipped };
}
