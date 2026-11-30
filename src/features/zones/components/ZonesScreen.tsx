import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AsyncView } from '@/components/AsyncView';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useAuth } from '@/features/auth/AuthProvider';
import { refreshMonitoredZones } from '@/features/surveillance/monitor';
import * as api from '../api';
import { useCirclePeople, useZones } from '../hooks';
import type { Zone } from '../types';
import { ZoneForm } from './ZoneForm';

type Pending = { kind: 'delete' | 'refuse'; zone: Zone } | null;

/** Mes zones de sécurité (#118) : liste, ajout, propositions à accepter ou refuser, activation, suppression confirmée. */
export default function ZonesScreen() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const patientId = profile!.id;
  const zones = useZones(patientId);
  const people = useCirclePeople();
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      const r = await action();
      if (r === 'too_many_active') setError(t('zones.errors.tooManyActive'));
      else if (r === 'error') setError(t('common.error'));
    } catch {
      setError(t('common.error'));
    }
    zones.reload();
    // Le système du téléphone suit les zones actives : on le met à jour tout de suite (silencieux si la surveillance est éteinte).
    void refreshMonitoredZones(patientId).catch(() => undefined);
  };

  const proposer = (z: Zone) => {
    const name = z.createdBy ? people.data?.[z.createdBy] : undefined;
    return name ? t('zones.proposedBy', { name }) : t('zones.proposedByUnknown');
  };

  const confirm = () => {
    if (!pending) return;
    const { zone } = pending;
    setPending(null);
    void run(() => api.deleteZone(zone.id));
  };

  const small = 'min-h-11 rounded-full border px-3 text-sm';

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader title={t('zones.title')} subtitle={t('zones.subtitle')} backTo="/patient/settings" />
      <p className="text-sm text-ink/80">{t('zones.intro')}</p>
      {error && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {error}
        </p>
      )}

      <AsyncView state={zones}>
        {(list) => {
          const proposed = list.filter((z) => z.status === 'proposed' && z.createdBy !== patientId);
          const mine = list.filter((z) => !proposed.includes(z));
          return (
            <>
              {proposed.length > 0 && (
                <section className="card flex flex-col gap-2" aria-labelledby="zones-proposals">
                  <h2 id="zones-proposals">{t('zones.proposals')}</h2>
                  <p className="text-sm text-ink/70">{t('zones.acceptHelp')}</p>
                  <ul className="flex flex-col gap-3">
                    {proposed.map((z) => (
                      <li key={z.id} className="flex flex-col gap-1">
                        <p className="font-medium">{z.name}</p>
                        <p className="text-sm text-ink/70">{t('zones.radiusValue', { meters: z.radiusM })}</p>
                        <p className="text-sm text-ink/70">{proposer(z)}</p>
                        <div className="flex gap-2">
                          <button
                            className="btn min-h-11"
                            aria-label={t('zones.acceptLabel', { name: z.name })}
                            onClick={() => void run(() => api.setZoneStatus(z.id, 'active'))}
                          >
                            {t('zones.accept')}
                          </button>
                          <button
                            className="btn-danger min-h-11"
                            aria-label={t('zones.refuseLabel', { name: z.name })}
                            onClick={() => setPending({ kind: 'refuse', zone: z })}
                          >
                            {t('zones.refuse')}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="card flex flex-col gap-2" aria-labelledby="zones-mine">
                <h2 id="zones-mine">{t('zones.mine')}</h2>
                {mine.length === 0 && <p className="text-sm text-ink/70">{t('zones.empty')}</p>}
                <ul className="flex flex-col gap-3">
                  {mine.map((z) => (
                    <li key={z.id} className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{z.name}</p>
                        <p className="text-sm text-ink/70">{t('zones.radiusValue', { meters: z.radiusM })}</p>
                        <p className="text-sm text-ink/70">
                          {t(
                            z.status === 'active'
                              ? 'zones.statusActive'
                              : z.status === 'disabled'
                                ? 'zones.statusDisabled'
                                : 'zones.statusProposed',
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        {z.status === 'active' ? (
                          <button
                            className={`${small} border-sage text-sage-dark`}
                            aria-label={t('zones.disableLabel', { name: z.name })}
                            onClick={() => void run(() => api.setZoneStatus(z.id, 'disabled'))}
                          >
                            {t('zones.disable')}
                          </button>
                        ) : (
                          <button
                            className={`${small} border-sage text-sage-dark`}
                            aria-label={t('zones.enableLabel', { name: z.name })}
                            onClick={() => void run(() => api.setZoneStatus(z.id, 'active'))}
                          >
                            {t('zones.enable')}
                          </button>
                        )}
                        <button
                          className={`${small} border-terracotta text-terracotta-dark`}
                          aria-label={t('zones.deleteLabel', { name: z.name })}
                          onClick={() => setPending({ kind: 'delete', zone: z })}
                        >
                          {t('zones.delete')}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          );
        }}
      </AsyncView>

      {adding ? (
        <ZoneForm
          patientId={patientId}
          mode="own"
          onDone={() => {
            setAdding(false);
            zones.reload();
            void refreshMonitoredZones(patientId).catch(() => undefined);
          }}
        />
      ) : (
        <button className="btn" onClick={() => setAdding(true)}>
          {t('zones.add')}
        </button>
      )}

      {pending && (
        <ConfirmDialog
          open
          title={t(pending.kind === 'delete' ? 'zones.deleteTitle' : 'zones.refuseTitle', {
            name: pending.zone.name,
          })}
          description={t(pending.kind === 'delete' ? 'zones.deleteText' : 'zones.refuseText')}
          confirmLabel={t(pending.kind === 'delete' ? 'zones.delete' : 'zones.refuse')}
          onConfirm={confirm}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
