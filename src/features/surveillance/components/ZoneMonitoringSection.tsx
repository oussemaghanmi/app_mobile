import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { App } from '@capacitor/app';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { MonitorStatus } from '../logic';
import { startMonitoring, stopMonitoring, type StartResult } from '../monitor';
import { ZoneMonitor, zoneMonitoringSupported, type ZoneMonitorPlugin } from '../native';

/**
 * Paramètres → « Surveillance de mes zones » (#119, ADR-0020, ADR-0021). L'écran d'information précède TOUTE demande
 * d'autorisation : ce qui est envoyé, quand, à qui, comment arrêter, et les limites. Android installé seulement.
 */
export function ZoneMonitoringSection({
  patientId,
  supported = zoneMonitoringSupported(),
  plugin = ZoneMonitor,
  start = startMonitoring,
  stop = stopMonitoring,
}: {
  patientId: string;
  supported?: boolean;
  plugin?: ZoneMonitorPlugin;
  start?: typeof startMonitoring;
  stop?: typeof stopMonitoring;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<MonitorStatus | null>(null);
  const [informed, setInformed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<StartResult | 'stopped' | 'error' | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);

  const refresh = useCallback(() => {
    void plugin
      .status()
      .then(setStatus)
      .catch(() => setResult('error'));
  }, [plugin]);

  useEffect(() => {
    if (!supported) return;
    refresh();
    // Retour depuis la page de réglage « Toujours autoriser » : on relit l'état.
    const handle = App.addListener('appStateChange', ({ isActive }) => isActive && refresh());
    return () => void handle.then((h) => h.remove());
  }, [supported, refresh]);

  if (!supported) return null;

  const enable = async () => {
    setBusy(true);
    try {
      setResult(
        await start(patientId, {
          exitTitle: t('zoneMonitor.exitTitle'),
          exitBody: t('zoneMonitor.exitBody'),
          channelName: t('zoneMonitor.channelName'),
        }),
      );
    } catch {
      setResult('error');
    }
    setBusy(false);
    refresh();
  };

  const disable = async () => {
    setConfirmStop(false);
    setBusy(true);
    try {
      await stop(patientId, plugin);
      setResult('stopped');
    } catch {
      setResult('error');
    }
    setBusy(false);
    refresh();
  };

  const active = status?.configured ?? false;
  const message =
    result && result !== 'started' ? (
      <p role={result === 'stopped' ? 'status' : 'alert'} className="text-sm text-terracotta-dark">
        {t(`zoneMonitor.result.${result}`)}
      </p>
    ) : null;

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="zone-monitor-title">
      <h2 id="zone-monitor-title">{t('zoneMonitor.title')}</h2>
      {active ? (
        <>
          <p role="status" className="text-sm text-sage-dark">
            {t('zoneMonitor.active', { count: status?.zones ?? 0 })}
          </p>
          <button className="btn-danger" disabled={busy} onClick={() => setConfirmStop(true)}>
            {t('zoneMonitor.stop')}
          </button>
        </>
      ) : informed ? (
        <>
          <ul className="flex list-disc flex-col gap-1 ps-5 text-sm text-ink/80">
            <li>{t('zoneMonitor.info.what')}</li>
            <li>{t('zoneMonitor.info.who')}</li>
            <li>{t('zoneMonitor.info.always')}</li>
            <li>{t('zoneMonitor.info.limits')}</li>
            <li>{t('zoneMonitor.info.stop')}</li>
          </ul>
          <button className="btn" disabled={busy} onClick={() => void enable()}>
            {t('zoneMonitor.accept')}
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-ink/80">{t('zoneMonitor.text')}</p>
          <button className="btn" onClick={() => setInformed(true)}>
            {t('zoneMonitor.enable')}
          </button>
        </>
      )}
      {message}
      <p role="note" className="text-sm text-ink/80">
        {t('zoneMonitor.limit')}
      </p>
      <ConfirmDialog
        open={confirmStop}
        title={t('zoneMonitor.stopTitle')}
        description={t('zoneMonitor.stopText')}
        danger
        confirmLabel={t('zoneMonitor.stop')}
        onConfirm={() => void disable()}
        onCancel={() => setConfirmStop(false)}
      />
    </section>
  );
}
