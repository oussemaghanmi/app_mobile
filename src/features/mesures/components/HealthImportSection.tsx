import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  IMPORTABLE_TYPES,
  readImportSettings,
  saveImportSettings,
  type HealthStoreAdapter,
  type ImportableType,
  type ImportSettings,
  type StoreStatus,
} from '../healthImport';
import { currentHealthStore } from '../healthStore';
import { syncHealthStore, type SyncResult } from '../sync';

const DEFAULT_TYPES: ImportableType[] = ['heart_rate', 'blood_pressure', 'blood_glucose'];

/**
 * Paramètres → « Importer depuis Health Connect » (#124). L'écran d'information précède toute autorisation : ce qui
 * est lu, pourquoi, qui le voit. La personne choisit les types ; seuls ceux-là sont demandés. Arrêt possible à tout
 * moment ; les autorisations se retirent dans Health Connect. Android installé seulement.
 */
export function HealthImportSection({
  adapter: given,
  supported = given !== undefined || currentHealthStore() !== null,
  sync = syncHealthStore,
}: {
  supported?: boolean;
  adapter?: HealthStoreAdapter;
  sync?: (a: HealthStoreAdapter) => Promise<SyncResult | null>;
}) {
  const { t } = useTranslation();
  const adapter = (given ?? currentHealthStore()) as HealthStoreAdapter;
  // Textes : « Health Connect » ou « Apple Santé » selon le magasin.
  const k = (key: string) =>
    adapter?.source === 'health_kit' ? `healthImport.ios.${key}` : `healthImport.${key}`;
  const [settings, setSettings] = useState<ImportSettings>(readImportSettings);
  const [status, setStatus] = useState<StoreStatus | null>(null);
  const [informed, setInformed] = useState(false);
  const [chosen, setChosen] = useState<ImportableType[]>(
    settings.types.length ? settings.types : DEFAULT_TYPES,
  );
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SyncResult | 'denied' | 'error' | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);

  useEffect(() => {
    if (!supported || !adapter) return;
    void adapter
      .status()
      .then(setStatus)
      .catch(() => setResult('error'));
  }, [supported, adapter]);

  if (!supported) return null;

  const update = (next: ImportSettings) => {
    setSettings(next);
    saveImportSettings(next);
  };

  const runSync = async () => {
    setBusy(true);
    try {
      setResult(await sync(adapter));
      setSettings(readImportSettings());
    } catch {
      setResult('error');
    }
    setBusy(false);
  };

  const enable = async () => {
    setBusy(true);
    try {
      const s = await adapter.requestAccess(chosen);
      setStatus(s);
      const granted = chosen.filter((c) => s.granted.includes(c));
      if (granted.length === 0) {
        setResult('denied');
        setBusy(false);
        return;
      }
      update({ enabled: true, types: chosen, lastSync: settings.lastSync });
      setBusy(false);
      await runSync();
    } catch {
      setResult('error');
      setBusy(false);
    }
  };

  const toggle = (type: ImportableType, on: boolean) =>
    setChosen((c) => (on ? [...c, type] : c.filter((x) => x !== type)));

  const typeName = (code: string) => t(`measures.types.${code}`);

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="health-import-title">
      <h2 id="health-import-title">{t(k('title'))}</h2>
      {status && !status.available ? (
        <p className="text-sm text-ink/80">{t(k('unavailable'))}</p>
      ) : settings.enabled ? (
        <>
          <p role="status" className="text-sm text-sage-dark">
            {t('healthImport.active', { types: settings.types.map(typeName).join(', ') })}
          </p>
          {status && status.available && settings.types.some((c) => !status.granted.includes(c)) && (
            <p role="note" className="rounded-xl bg-terracotta/10 px-3 py-2 text-sm">
              {t('healthImport.partialDenied', {
                types: settings.types
                  .filter((c) => !status.granted.includes(c))
                  .map(typeName)
                  .join(', '),
              })}
            </p>
          )}
          {settings.lastSync && (
            <p className="text-sm text-ink/80">
              {t('healthImport.lastSync', { date: new Date(settings.lastSync).toLocaleString() })}
            </p>
          )}
          <button className="btn" disabled={busy} onClick={() => void runSync()}>
            {t('healthImport.syncNow')}
          </button>
          <button className="btn-danger" disabled={busy} onClick={() => setConfirmStop(true)}>
            {t('healthImport.stop')}
          </button>
        </>
      ) : informed ? (
        <>
          <ul className="flex list-disc flex-col gap-1 ps-5 text-sm text-ink/80">
            <li>{t('healthImport.info.what')}</li>
            <li>{t('healthImport.info.who')}</li>
            <li>{t('healthImport.info.when')}</li>
            <li>{t('healthImport.info.stop')}</li>
          </ul>
          <fieldset className="flex flex-col">
            <legend className="text-sm font-semibold">{t('healthImport.chooseTypes')}</legend>
            {IMPORTABLE_TYPES.map((type) => (
              <label key={type} className="flex min-h-11 items-center justify-between gap-3">
                {typeName(type)}
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-sage-dark"
                  checked={chosen.includes(type)}
                  onChange={(e) => toggle(type, e.target.checked)}
                />
              </label>
            ))}
          </fieldset>
          <button className="btn" disabled={busy || chosen.length === 0} onClick={() => void enable()}>
            {t('healthImport.accept')}
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-ink/80">{t(k('text'))}</p>
          <button className="btn" onClick={() => setInformed(true)}>
            {t('healthImport.enable')}
          </button>
        </>
      )}
      {result === 'denied' && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t(k('denied'))}
        </p>
      )}
      {result === 'error' && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('common.error')}
        </p>
      )}
      {result && typeof result === 'object' && (
        <p role="status" className="text-sm text-ink/80">
          {t('healthImport.report', {
            imported: result.imported,
            ignored: result.unknownType + result.invalid,
          })}
          {/* Apple Santé : un refus ressemble à « aucune donnée » ; ne jamais conclure « pas de mesure » (#148). */}
          {adapter.source === 'health_kit' &&
            result.imported + result.duplicates + result.unknownType + result.invalid === 0 && (
              <> {t('healthImport.ios.empty')}</>
            )}
        </p>
      )}
      <ConfirmDialog
        open={confirmStop}
        title={t('healthImport.stopTitle')}
        description={t(k('stopText'))}
        confirmLabel={t('healthImport.stop')}
        danger
        onConfirm={() => {
          setConfirmStop(false);
          update({ ...settings, enabled: false });
          void adapter.openSettings().catch(() => undefined);
        }}
        onCancel={() => setConfirmStop(false)}
      />
    </section>
  );
}
