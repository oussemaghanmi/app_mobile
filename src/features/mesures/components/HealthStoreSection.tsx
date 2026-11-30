import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { intlLocale } from '@/lib/format';
import * as api from '../api';
import { healthConnectAdapter } from '../health-connect';
import { STORE_TYPES, type HealthStoreAdapter, type StoreAvailability } from '../health-store';
import { syncHealthStore, type SyncResult } from '../sync';
import type { MeasurementType } from '../types';

type Message =
  | { kind: 'synced'; added: number }
  | { kind: 'denied' }
  | { kind: 'noPermission' }
  | { kind: 'stopped' }
  | { kind: 'error' };

const SECONDARY =
  'min-h-11 rounded-xl border border-sage-dark px-4 py-3 font-medium text-sage-dark active:bg-sage/10 disabled:opacity-50';

/**
 * Import depuis le magasin de santé du téléphone (#124) : Health Connect sur Android. Écran d'information AVANT toute
 * demande de permission (ce qui est lu, pourquoi, qui le voit), choix des types par la personne, consentement enregistré
 * en base (ADR-0014), synchronisation à l'ouverture et sur demande, retrait à tout moment. Rien ne s'affiche sur une
 * plateforme sans magasin pris en charge (web, Android avant 14).
 */
export function HealthStoreSection({
  types,
  onImported,
  adapter = healthConnectAdapter,
}: {
  types: MeasurementType[];
  onImported: () => void;
  adapter?: HealthStoreAdapter;
}) {
  const { t, i18n } = useTranslation();
  const titleId = useId();
  const [availability, setAvailability] = useState<StoreAvailability | null>(null);
  const [connection, setConnection] = useState<api.StoreConnection | null | undefined>(undefined);
  const [step, setStep] = useState<'idle' | 'info'>('idle');
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  const autoSynced = useRef(false);
  const when = new Intl.DateTimeFormat(intlLocale(i18n.language), {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const storeName = t(`measures.sources.${adapter.source}`);

  const refresh = useCallback(async () => {
    const c = await api.getStoreConnection(adapter.source);
    setConnection(c);
    return c;
  }, [adapter]);

  const showResult = useCallback(
    (r: SyncResult) => {
      if (r.status === 'done') {
        setMessage({ kind: 'synced', added: r.added });
        if (r.added > 0) onImported();
      } else if (r.status === 'no_permission') setMessage({ kind: 'noPermission' });
      else if (r.status !== 'no_consent') setMessage({ kind: 'error' });
    },
    [onImported],
  );

  const sync = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      showResult(await syncHealthStore(adapter, types));
      await refresh();
    } catch {
      setMessage({ kind: 'error' });
    } finally {
      setBusy(false);
    }
  }, [adapter, types, refresh, showResult]);

  useEffect(() => {
    let alive = true;
    void adapter.availability().then(async (a) => {
      if (!alive) return;
      setAvailability(a);
      if (a !== 'available') return;
      try {
        const c = await refresh();
        // Synchronisation à l'ouverture de l'écran, une seule fois, et seulement après consentement.
        if (alive && c && !autoSynced.current) {
          autoSynced.current = true;
          void sync();
        }
      } catch {
        if (alive) setMessage({ kind: 'error' });
      }
    });
    return () => {
      alive = false;
    };
  }, [adapter, refresh, sync]);

  if (availability === null || availability === 'unsupported') return null;

  const accept = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const granted = await adapter.requestAccess(chosen);
      if (granted.length === 0) {
        // Refus : aucun consentement enregistré, rien n'est lu.
        setMessage({ kind: adapter.denialVisible ? 'denied' : 'noPermission' });
        return;
      }
      await api.connectStore(adapter.source, storeName);
      setStep('idle');
      await refresh();
      showResult(await syncHealthStore(adapter, types));
      await refresh();
    } catch {
      setMessage({ kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    setConfirmStop(false);
    setBusy(true);
    setMessage(null);
    try {
      await api.disconnectStore(adapter.source);
      await adapter.revoke().catch(() => undefined);
      await refresh();
      setMessage({ kind: 'stopped' });
    } catch {
      setMessage({ kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const toggle = (code: string, on: boolean) =>
    setChosen((c) => (on ? [...c, code] : c.filter((x) => x !== code)));

  const messageText = (m: Message) => {
    switch (m.kind) {
      case 'synced':
        return m.added > 0 ? t('measures.store.synced', { count: m.added }) : t('measures.store.syncedNone');
      case 'denied':
        return t('measures.store.denied', { store: storeName });
      case 'noPermission':
        return t('measures.store.noPermission', { store: storeName });
      case 'stopped':
        return t('measures.store.stopped', { store: storeName });
      default:
        return t('common.error');
    }
  };

  return (
    <section className="card flex flex-col gap-3" aria-labelledby={titleId}>
      <h2 id={titleId}>{t('measures.store.title', { store: storeName })}</h2>

      {availability === 'not_installed' && (
        <p className="text-sm text-ink/80">{t('measures.store.notInstalled', { store: storeName })}</p>
      )}

      {availability === 'available' && connection === null && step === 'idle' && (
        <>
          <p className="text-sm text-ink/80">{t('measures.store.intro', { store: storeName })}</p>
          <button className="btn" onClick={() => setStep('info')}>
            {t('measures.store.connect', { store: storeName })}
          </button>
        </>
      )}

      {availability === 'available' && connection === null && step === 'info' && (
        <div className="flex flex-col gap-3">
          <h3 className="font-medium">{t('measures.store.infoTitle')}</h3>
          <ul className="flex list-disc flex-col gap-1 ps-5 text-sm text-ink/80">
            <li>{t('measures.store.infoWhat', { store: storeName })}</li>
            <li>{t('measures.store.infoWhy')}</li>
            <li>{t('measures.store.infoWho')}</li>
            <li>{t('measures.store.infoWhen')}</li>
            <li>{t('measures.store.infoStop')}</li>
            <li>{t('measures.store.infoNotMedical')}</li>
          </ul>
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 font-medium">{t('measures.store.chooseTypes')}</legend>
            {STORE_TYPES.map((code) => (
              <label key={code} className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-sage-dark"
                  checked={chosen.includes(code)}
                  onChange={(e) => toggle(code, e.target.checked)}
                />
                {t(`measures.types.${code}`)}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button className="btn" disabled={busy || chosen.length === 0} onClick={() => void accept()}>
              {t('measures.store.accept')}
            </button>
            <button className={SECONDARY} disabled={busy} onClick={() => setStep('idle')}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}

      {availability === 'available' && connection && (
        <>
          <p className="text-sm text-ink/80">
            {connection.lastSyncAt
              ? t('measures.store.lastSync', { date: when.format(new Date(connection.lastSyncAt)) })
              : t('measures.store.neverSynced')}
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn" disabled={busy} onClick={() => void sync()}>
              {busy ? t('measures.store.syncing') : t('measures.store.syncNow')}
            </button>
            <button className={SECONDARY} onClick={() => void adapter.openSettings().catch(() => undefined)}>
              {t('measures.store.permissions')}
            </button>
            <button className="btn-danger" disabled={busy} onClick={() => setConfirmStop(true)}>
              {t('measures.store.stop')}
            </button>
          </div>
        </>
      )}

      {message && (
        <p
          role={message.kind === 'error' || message.kind === 'denied' ? 'alert' : 'status'}
          className={
            message.kind === 'error' || message.kind === 'denied' ? 'text-sm text-terracotta-dark' : 'text-sm'
          }
        >
          {messageText(message)}
        </p>
      )}
      {(message?.kind === 'denied' || message?.kind === 'noPermission') && (
        <button className={SECONDARY} onClick={() => void adapter.openSettings().catch(() => undefined)}>
          {t('measures.store.permissions')}
        </button>
      )}

      {confirmStop && (
        <ConfirmDialog
          open
          title={t('measures.store.stopTitle', { store: storeName })}
          description={t('measures.store.stopText')}
          confirmLabel={t('measures.store.stop')}
          onConfirm={() => void stop()}
          onCancel={() => setConfirmStop(false)}
        />
      )}
    </section>
  );
}
