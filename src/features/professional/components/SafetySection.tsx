import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui/Icon';
import { AsyncView } from '@/components/AsyncView';
import { useZones } from '@/features/zones/hooks';
import { ProposeZoneSection } from '@/features/zones/components/ProposeZoneSection';
import { formatTime, intlLocale, timeAgo } from '@/lib/format';
import * as api from '../api';
import { useOpenAlerts } from '../hooks';

const LiveLocationMap = lazy(() => import('./LiveLocationMap'));

/**
 * Sécurité d'un patient pour le soignant affecté : alertes ouvertes (si le patient a autorisé les alertes aux
 * soignants), dernière position partagée pendant l'alerte (si le patient y a consenti), « pris en compte », et zones
 * (nom, rayon, statut : jamais le centre).
 */
export function SafetySection({ patientId, me, name }: { patientId: string; me: string; name?: string }) {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n.language);
  const alerts = useOpenAlerts(patientId, me);
  const zones = useZones(patientId);
  const [mapFor, setMapFor] = useState<string | null>(null);
  const [ackError, setAckError] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <section className="card" aria-labelledby="alerts-title">
        <h2 id="alerts-title" className="flex items-center gap-2 text-lg">
          <Icon name="alert" className="h-5 w-5 text-terracotta-dark" />
          {t('pro.safety.alertsTitle')}
        </h2>
        <AsyncView state={alerts} isEmpty={(l) => l.length === 0} empty={t('pro.safety.noAlert')}>
          {(list) => (
            <ul className="mt-2 flex flex-col gap-3">
              {list.map((a) => (
                <li key={a.id} className="rounded-xl border-s-4 border-terracotta-dark bg-terracotta/10 p-3">
                  <p className="font-medium">
                    {t(`pro.triage.reason.${a.kind}`)}
                    {a.zoneName ? ` — ${a.zoneName}` : ''}
                  </p>
                  <p className="text-sm text-ink/70">
                    {timeAgo(a.createdAt, i18n.language)} · {formatTime(a.createdAt, locale)}
                  </p>
                  {a.lastPosition ? (
                    <div className="mt-2 flex flex-col gap-2">
                      <p className="text-sm">
                        {t('pro.safety.lastPosition', {
                          when: timeAgo(a.lastPosition.recordedAt, i18n.language),
                        })}
                        {a.lastPosition.accuracyM
                          ? ` · ${t('pro.safety.accuracy', { meters: a.lastPosition.accuracyM })}`
                          : ''}
                      </p>
                      <button
                        type="button"
                        className="min-h-11 self-start text-sm font-medium text-sage-dark underline"
                        aria-expanded={mapFor === a.id}
                        onClick={() => setMapFor((cur) => (cur === a.id ? null : a.id))}
                      >
                        {mapFor === a.id ? t('pro.safety.hideMap') : t('pro.safety.showMap')}
                      </button>
                      {mapFor === a.id && (
                        <>
                          <Suspense fallback={<p className="text-sm">{t('zones.mapLoading')}</p>}>
                            <LiveLocationMap
                              lat={a.lastPosition.lat}
                              lng={a.lastPosition.lng}
                              accuracyM={a.lastPosition.accuracyM}
                            />
                          </Suspense>
                          <p className="text-xs text-ink/70">{t('pro.safety.mapPrivacy')}</p>
                        </>
                      )}
                    </div>
                  ) : (
                    <p className="mt-1 text-sm text-ink/70">{t('pro.safety.noPosition')}</p>
                  )}
                  {a.ackedByMe ? (
                    <p className="mt-2 flex items-center gap-1 text-sm text-sage-dark">
                      <Icon name="check" className="h-4 w-4" />
                      {t('pro.safety.acked')}
                    </p>
                  ) : (
                    <button
                      type="button"
                      className="btn mt-2 min-h-11"
                      onClick={async () => {
                        setAckError(false);
                        try {
                          await api.ackAlert(a.id);
                          alerts.reload();
                        } catch {
                          setAckError(true);
                        }
                      }}
                    >
                      {t('pro.safety.ack')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </AsyncView>
        {ackError && (
          <p role="alert" className="mt-2 text-sm text-terracotta-dark">
            {t('common.error')}
          </p>
        )}
        <p className="mt-3 text-xs text-ink/70">{t('pro.safety.consentNote')}</p>
      </section>

      <section className="card" aria-labelledby="zones-title">
        <h2 id="zones-title" className="flex items-center gap-2 text-lg">
          <Icon name="pin" className="h-5 w-5 text-sage-dark" />
          {t('pro.safety.zonesTitle')}
        </h2>
        <AsyncView state={zones} isEmpty={(l) => l.length === 0} empty={t('pro.safety.noZones')}>
          {(list) => (
            <ul className="mt-2 divide-y divide-black/5">
              {list.map((z) => (
                <li key={z.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="flex-1">
                    <span className="font-medium">{z.name}</span>
                    <span className="block text-xs text-ink/70">
                      {t('zones.radiusValue', { meters: z.radiusM })}
                    </span>
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs ${z.status === 'active' ? 'bg-sage/20 text-sage-dark' : z.status === 'proposed' ? 'bg-terracotta/15 text-terracotta-dark' : 'bg-ink/10 text-ink/70'}`}
                  >
                    {t(
                      z.status === 'active'
                        ? 'zones.statusActive'
                        : z.status === 'proposed'
                          ? 'zones.statusProposed'
                          : 'zones.statusDisabled',
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </AsyncView>
        <p className="mt-2 text-xs text-ink/70">{t('pro.safety.zonesPrivacy')}</p>
      </section>

      <ProposeZoneSection patientId={patientId} name={name} />
    </div>
  );
}
