import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { App } from '@capacitor/app';
import { Icon } from '@/components/ui/Icon';
import { sortedChecks, type ReliabilityStatus } from '../diagnostic';
import { openSetting, readStatus, reliabilitySupported } from '../native';

/**
 * Paramètres → « Fiabilité des rappels » (#141) : réglages du téléphone qui empêchent rappels et vérifications
 * d'arriver à l'heure, avec un bouton qui ouvre le bon écran système. Android installé seulement.
 */
export function ReliabilitySection({
  supported = reliabilitySupported(),
  read = readStatus,
  open = openSetting,
}: {
  supported?: boolean;
  read?: () => Promise<ReliabilityStatus>;
  open?: typeof openSetting;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<ReliabilityStatus | null>(null);
  const [error, setError] = useState(false);

  const refresh = useCallback(() => {
    void read()
      .then((s) => {
        setStatus(s);
        setError(false);
      })
      .catch(() => setError(true));
  }, [read]);

  useEffect(() => {
    if (!supported) return;
    refresh();
    // Retour depuis l'écran des réglages : on relit l'état.
    const handle = App.addListener('appStateChange', ({ isActive }) => isActive && refresh());
    return () => void handle.then((h) => h.remove());
  }, [supported, refresh]);

  if (!supported) return null;

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="reliability-title">
      <h2 id="reliability-title">{t('reliability.title')}</h2>
      <p className="text-sm text-ink/80">{t('reliability.text')}</p>
      {error && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('reliability.error')}
        </p>
      )}
      {status && (
        <ul className="flex flex-col gap-3">
          {sortedChecks(status).map((c) => (
            <li key={c.id} className="flex flex-col gap-1">
              <p className="flex items-center gap-2 font-semibold">
                <Icon
                  name={c.ok ? 'check' : 'alert'}
                  className={`h-5 w-5 ${c.ok ? 'text-sage-dark' : 'text-terracotta-dark'}`}
                />
                {t(`reliability.${c.id}.title`)}
                <span className="sr-only">
                  {t(
                    c.ok
                      ? 'reliability.ok'
                      : c.level === 'blocking'
                        ? 'reliability.blocking'
                        : 'reliability.advised',
                  )}
                </span>
              </p>
              <p className="text-sm text-ink/80">
                {t(c.ok ? `reliability.${c.id}.ok` : `reliability.${c.id}.problem`)}
              </p>
              {!c.ok && (
                <button className="btn" onClick={() => void open(c.target).catch(() => setError(true))}>
                  {t(`reliability.${c.id}.fix`)}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p role="note" className="text-sm text-ink/80">
        {t('reliability.limit')}
      </p>
    </section>
  );
}
