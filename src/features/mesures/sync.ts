// Synchronisation d'un magasin de santé (#124) : à l'ouverture de l'application et sur demande, jamais en arrière-plan.
import * as api from './api';
import {
  readImportSettings,
  readStart,
  saveImportSettings,
  toRows,
  type ConversionReport,
  type HealthStoreAdapter,
} from './healthImport';

export interface SyncResult extends Omit<ConversionReport, 'rows'> {
  imported: number;
}

export async function syncHealthStore(
  adapter: HealthStoreAdapter,
  deps: Pick<typeof api, 'listTypes' | 'existingRefs' | 'importRows'> = api,
  now = new Date(),
): Promise<SyncResult | null> {
  const settings = readImportSettings();
  if (!settings.enabled || settings.types.length === 0) return null;
  const status = await adapter.status();
  if (!status.available) return null;
  const types = settings.types.filter((t) => status.granted.includes(t));
  if (types.length === 0) return null;
  const since = readStart(settings, now);
  const [records, known, existing] = await Promise.all([
    adapter.readSince(since, types),
    deps.listTypes(),
    deps.existingRefs(adapter.source, since),
  ]);
  const { rows, ...report } = toRows(records, adapter.source, known, existing, now);
  const imported = rows.length ? await deps.importRows(rows) : 0;
  saveImportSettings({ ...settings, lastSync: now.toISOString() });
  return { ...report, imported };
}
