import { useCallback, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/features/auth/AuthProvider';
import { Icon } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useSos } from '../hooks';
import type { LocationProvider } from '../location';
import { defaultLocationProvider } from '../nativeLocation';
import { notifySos, type SosNotificationKind } from '../notifications';

/** Écran SOS (#139) : déclenchement en deux étapes, appel du 190, partage de position pendant l'alerte, arrêt. */
export default function SosScreen({ location }: { location?: LocationProvider }) {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const native = useMemo(
    () =>
      defaultLocationProvider({
        title: t('sos.notifTitle'),
        body: t('sos.notifBody'),
        channelName: t('sos.channelName'),
      }),
    [t],
  );
  const notify = useCallback(
    (kind: SosNotificationKind) =>
      void notifySos({
        title: t(kind === 'queued' ? 'sos.queuedNotifTitle' : 'sos.sentNotifTitle'),
        body: t(kind === 'queued' ? 'sos.queuedNotifBody' : 'sos.sentNotifBody'),
      }).catch(() => undefined),
    [t],
  );
  const { state, start, stop } = useSos(profile?.id ?? '', location ?? native, notify);
  const [confirming, setConfirming] = useState(false);
  const [share, setShare] = useState(false);
  const titleId = useId();

  if (!profile) return null;

  const call190 = (
    <a href="tel:190" className="btn flex min-h-12 items-center justify-center gap-2 bg-terracotta-dark">
      <Icon name="phone" className="h-5 w-5" />
      {t('emergency.call')}
    </a>
  );

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader title={t('sos.title')} subtitle={t('sos.subtitle')} />
      <p role="note" className="rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-ink">
        {t('sos.limit')}
      </p>

      {state.phase === 'active' ? (
        <section aria-labelledby={titleId} className="card flex flex-col gap-3 border-2 border-terracotta">
          <h2 id={titleId} className="flex items-center gap-2 text-xl text-terracotta-dark">
            <Icon name="alert" className="h-6 w-6" />
            {t('sos.active')}
          </h2>
          <div role="status" className="flex flex-col gap-2 text-sm">
            {state.notified !== null && <p>{t('sos.notified', { count: state.notified })}</p>}
            {state.notices.includes('not_configured') && <p>{t('sos.notConfigured')}</p>}
            {state.notices.includes('error') && <p className="text-terracotta-dark">{t('sos.error')}</p>}
            {state.sharing && <p>{t('sos.sharingOn')}</p>}
            {state.notices.includes('sharing_denied') && (
              <p className="text-terracotta-dark">{t('sos.sharingDenied')}</p>
            )}
          </div>
          {call190}
          <button
            type="button"
            className="min-h-12 rounded-xl border border-ink/40 px-4 py-3 font-medium"
            onClick={() => void stop()}
          >
            {t('sos.stop')}
          </button>
        </section>
      ) : (
        <>
          {state.phase === 'queued' && (
            <p role="alert" className="rounded-xl border border-terracotta px-3 py-2 text-sm">
              {t('sos.queued')}
            </p>
          )}
          {state.phase === 'idle' && state.notice === 'stopped' && (
            <p role="status" className="text-sm text-sage-dark">
              {t('sos.stopped')}
            </p>
          )}
          {state.phase === 'idle' && state.notice === 'error' && (
            <p role="alert" className="text-sm text-terracotta-dark">
              {t('sos.error')}
            </p>
          )}

          {!confirming ? (
            <button
              type="button"
              className="flex min-h-24 items-center justify-center gap-3 rounded-xl bg-terracotta-dark px-4 py-3 text-xl font-medium text-white active:brightness-90 disabled:opacity-50"
              onClick={() => setConfirming(true)}
              disabled={state.phase === 'starting' || state.phase === 'queued'}
            >
              <Icon name="alert" className="h-7 w-7" />
              {t('sos.button')}
            </button>
          ) : (
            <section aria-labelledby={titleId} className="card flex flex-col gap-3">
              <h2 id={titleId} className="text-lg">
                {t('sos.confirmTitle')}
              </h2>
              <p className="text-sm">{t('sos.confirmText')}</p>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={share}
                  onChange={(e) => setShare(e.target.checked)}
                />
                {t('sos.shareLocation')}
              </label>
              <button
                type="button"
                className="min-h-12 rounded-xl bg-terracotta-dark px-4 py-3 font-medium text-white active:brightness-90"
                onClick={() => {
                  setConfirming(false);
                  void start(share);
                }}
              >
                {t('sos.alertCircle')}
              </button>
              <button
                type="button"
                className="min-h-11 rounded-xl border border-ink/40 px-4 py-3 font-medium"
                onClick={() => setConfirming(false)}
              >
                {t('common.cancel')}
              </button>
            </section>
          )}
          {call190}
        </>
      )}
    </div>
  );
}
