import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { AsyncView } from '@/components/AsyncView';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { intlLocale } from '@/lib/format';
import { deleteImported } from '@/features/mesures/api';
import { healthConnectSupported } from '@/features/mesures/healthConnect';
import { HealthImportSection } from '@/features/mesures/components/HealthImportSection';
import { deleteDevice, type RegisteredDevice } from '../api';
import { useDevices, useImportedCounts } from '../hooks';

/**
 * « Mes appareils » (#126) : les sources de mesures, ce qui a été importé, et la suppression, sous le contrôle de la
 * personne. Les mesures saisies à la main ne sont JAMAIS supprimées d'ici (seules les sources d'import le sont) ;
 * toute suppression est définitive et demande une confirmation (règle 8). Sur le web ou sur iOS, aucun adaptateur
 * n'existe encore : l'écran le dit au lieu d'échouer.
 */
export default function DevicesScreen({
  supported = healthConnectSupported(),
  platform = Capacitor.getPlatform(),
}: {
  supported?: boolean;
  platform?: string;
}) {
  const { t, i18n } = useTranslation();
  const counts = useImportedCounts();
  const devices = useDevices();
  const [wipe, setWipe] = useState<string | null>(null);
  const [removing, setRemoving] = useState<RegisteredDevice | null>(null);
  const [error, setError] = useState(false);
  const locale = intlLocale(i18n.language);
  const when = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const source = (s: string) => t(`measures.sources.${s}`);
  const connection = (c: string) => {
    for (const key of [`devices.connections.${c}`, `measures.sources.${c}`])
      if (i18n.exists(key)) return t(key);
    return c;
  };

  const run = async (action: () => Promise<void>, reload: () => void) => {
    setError(false);
    try {
      await action();
      reload();
    } catch {
      setError(true);
    }
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader
        title={t('devicesScreen.title')}
        subtitle={t('devicesScreen.subtitle')}
        backTo="/patient/settings"
      />
      <p className="text-sm text-ink/80">{t('devicesScreen.control')}</p>
      {error && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('common.error')}
        </p>
      )}

      <section aria-labelledby="dev-sources" className="flex flex-col gap-2">
        <h2 id="dev-sources">{t('devicesScreen.sources')}</h2>
        {supported ? (
          <HealthImportSection />
        ) : (
          <p role="note" className="card text-sm">
            {platform === 'web' ? t('devicesScreen.webOnly') : t('devicesScreen.unavailable')}
          </p>
        )}
      </section>

      <section aria-labelledby="dev-imported" className="flex flex-col gap-2">
        <h2 id="dev-imported">{t('devicesScreen.imported')}</h2>
        <p className="text-sm text-ink/80">{t('devicesScreen.importedHelp')}</p>
        <AsyncView state={counts}>
          {(all) => {
            const present = Object.entries(all).filter(([, n]) => n > 0);
            return present.length === 0 ? (
              <p className="text-sm text-ink/70">{t('devicesScreen.importedNone')}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {present.map(([s, n]) => (
                  <li key={s} className="card flex items-center justify-between gap-2">
                    <span>{t('devicesScreen.importedCount', { source: source(s), count: n })}</span>
                    <button
                      className="btn-danger shrink-0"
                      aria-label={t('devicesScreen.wipeLabel', { source: source(s) })}
                      onClick={() => setWipe(s)}
                    >
                      {t('devicesScreen.wipe')}
                    </button>
                  </li>
                ))}
              </ul>
            );
          }}
        </AsyncView>
      </section>

      <section aria-labelledby="dev-registered" className="flex flex-col gap-2">
        <h2 id="dev-registered">{t('devicesScreen.registered')}</h2>
        <AsyncView state={devices} isEmpty={(d) => d.length === 0} empty={t('devicesScreen.registeredNone')}>
          {(list) => (
            <ul className="flex flex-col gap-2">
              {list.map((d) => (
                <li key={d.id} className="card flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">{d.displayName}</p>
                    <p className="text-sm text-ink/70">{connection(d.connection)}</p>
                    <p className="text-sm text-ink/70">
                      {d.lastSyncAt
                        ? t('devicesScreen.lastSync', { date: when.format(new Date(d.lastSyncAt)) })
                        : t('devicesScreen.neverSynced')}
                    </p>
                  </div>
                  <button
                    className="btn-danger shrink-0"
                    aria-label={t('devicesScreen.removeLabel', { name: d.displayName })}
                    onClick={() => setRemoving(d)}
                  >
                    {t('devicesScreen.remove')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </AsyncView>
        <Link to="/patient/devices/new" className="btn inline-flex min-h-11 items-center self-start">
          {t('devicesScreen.add')}
        </Link>
      </section>

      <ConfirmDialog
        open={wipe !== null}
        title={t('devicesScreen.wipeTitle')}
        description={t('devicesScreen.wipeText', { source: wipe ? source(wipe) : '' })}
        confirmLabel={t('devicesScreen.wipe')}
        danger
        onConfirm={() => {
          const s = wipe;
          setWipe(null);
          if (s) void run(() => deleteImported(s), counts.reload);
        }}
        onCancel={() => setWipe(null)}
      />
      <ConfirmDialog
        open={removing !== null}
        title={t('devicesScreen.removeTitle')}
        description={t('devicesScreen.removeText', { name: removing?.displayName ?? '' })}
        confirmLabel={t('devicesScreen.remove')}
        danger
        onConfirm={() => {
          const d = removing;
          setRemoving(null);
          if (d) void run(() => deleteDevice(d.id), devices.reload);
        }}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
