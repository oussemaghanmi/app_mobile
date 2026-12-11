import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { enablePushAlerts, pushPermission, pushSupported, type PushResult } from '../push';

/** Paramètres : recevoir les alertes de sécurité de ses proches ou patients (#116). Android seulement pour l'instant. */
export function AlertPushSection() {
  const { t } = useTranslation();
  const [granted, setGranted] = useState(false);
  const [result, setResult] = useState<PushResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (pushSupported()) void pushPermission().then((p) => setGranted(p === 'granted'));
  }, []);

  if (!pushSupported()) return null;

  const enable = async () => {
    setBusy(true);
    const r = await enablePushAlerts(t('alerts.channelName')).catch((): PushResult => 'error');
    setResult(r);
    setGranted(r === 'enabled');
    setBusy(false);
  };

  return (
    <section className="card flex flex-col gap-2" aria-labelledby="alert-push-title">
      <h2 id="alert-push-title">{t('alerts.pushTitle')}</h2>
      <p className="text-sm text-ink/80">{t('alerts.pushText')}</p>
      {granted && result !== 'error' ? (
        <p role="status" className="text-sm text-sage-dark">
          {t('alerts.pushEnabled')}
        </p>
      ) : (
        <button className="btn" onClick={() => void enable()} disabled={busy}>
          {t('alerts.pushEnable')}
        </button>
      )}
      {result === 'denied' && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('alerts.pushDenied')}
        </p>
      )}
      {result === 'error' && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('alerts.pushError')}
        </p>
      )}
    </section>
  );
}
