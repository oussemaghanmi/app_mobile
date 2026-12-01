import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AsyncView } from '@/components/AsyncView';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { MedicalNotice } from '@/components/ui/MedicalNotice';
import { useAuth } from '@/features/auth/AuthProvider';
import { useFeatureConsent } from '@/features/consentements/hooks';
import { treatmentPath } from '../list';
import { useNoticeAvailability, useTreatments } from '../hooks';
import { useTreatmentFormat } from '../format';
import type { Treatment } from '../types';

/**
 * « Mes traitements » (#201) : en cours, puis anciens (arrêtés et versions antérieures). Les informations viennent de la
 * base (pas du modèle) et restent visibles même si la fonction d'explication est éteinte ou hors connexion.
 */
export default function TreatmentsScreen() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const state = useTreatments(profile?.id);
  const availability = useNoticeAvailability(state.data);
  const enabled = useFeatureConsent(profile?.id, 'treatment_explanation').enabled;
  const { date, period, times } = useTreatmentFormat();

  const card = (x: Treatment) => {
    const notice = availability.data?.[x.key];
    return (
      <li key={x.key}>
        <Link to={treatmentPath(x.key)} className="card flex min-h-11 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{x.medication}</span>
            {x.kind === 'stopped' && (
              <span className="rounded-full bg-ink/10 px-2 py-0.5 text-xs">{t('treatments.stopped')}</span>
            )}
            {x.kind === 'older' && x.validFrom && (
              <span className="rounded-full bg-terracotta/10 px-2 py-0.5 text-xs">
                {t('treatments.olderVersion', { date: date(x.validFrom) })}
              </span>
            )}
          </span>
          <span className="text-sm">
            {t('treatments.dosage', { dosage: '' })}
            <bdi>{x.dosage}</bdi>
          </span>
          <span className="text-sm">
            {t('treatments.times', { times: '' })}
            <bdi dir="ltr">{times(x)}</bdi>
          </span>
          <span className="text-sm text-ink/70">{period(x)}</span>
          {notice === false && <span className="text-sm text-ink/80">{t('treatments.noNotice')}</span>}
          {notice === null && <span className="text-sm text-ink/70">{t('treatments.noticeUnknown')}</span>}
          <span className="text-sm font-medium text-sage-dark">{t('treatments.open')}</span>
        </Link>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader
        title={t('treatments.title')}
        subtitle={t('treatments.subtitle')}
        backTo="/patient/meds"
      />
      <MedicalNotice />
      <p className="text-sm text-ink/80">{t('treatments.intro')}</p>
      {!enabled && (
        <p role="note" className="rounded-xl bg-terracotta/10 px-3 py-2 text-sm">
          {t('treatments.consentOff')}{' '}
          <Link to="/patient/settings" className="font-medium underline">
            {t('treatments.openSettings')}
          </Link>
        </p>
      )}
      <AsyncView
        state={state}
        isEmpty={(l) => l.current.length === 0 && l.past.length === 0}
        empty={t('treatments.empty')}
      >
        {(lists) => (
          <>
            <section aria-labelledby="treatments-current" className="flex flex-col gap-2">
              <h2 id="treatments-current">{t('treatments.current')}</h2>
              {lists.current.length === 0 ? (
                <p className="text-sm text-ink/70">{t('treatments.emptyCurrent')}</p>
              ) : (
                <ul className="flex flex-col gap-2">{lists.current.map(card)}</ul>
              )}
            </section>
            {lists.past.length > 0 && (
              <section aria-labelledby="treatments-past" className="flex flex-col gap-2">
                <h2 id="treatments-past">{t('treatments.past')}</h2>
                <ul className="flex flex-col gap-2">{lists.past.map(card)}</ul>
              </section>
            )}
          </>
        )}
      </AsyncView>
    </div>
  );
}
