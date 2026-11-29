import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useCheckinAnswer } from '../hooks';

/** Écran plein écran « Allez-vous bien ? » (#120) : deux gros boutons, appel du 190 avec « Non ». */
export default function CheckinScreen() {
  const { t } = useTranslation();
  const { state, answer } = useCheckinAnswer();

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader title={t('checkin.title')} />
      <p role="note" className="rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-ink">
        {t('checkin.limit')}
      </p>

      {state.phase === 'loading' && <p className="text-sm">{t('common.loading')}</p>}
      {state.phase === 'error' && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('checkin.error')}
        </p>
      )}
      {state.phase === 'none' && <p role="status">{t('checkin.none')}</p>}

      {state.phase === 'pending' && (
        <section className="flex flex-col gap-4" aria-labelledby="checkin-question">
          <h2 id="checkin-question" className="text-center text-3xl">
            {t('checkin.question')}
          </h2>
          <button
            type="button"
            className="flex min-h-24 items-center justify-center gap-3 rounded-2xl bg-sage-dark px-4 py-3 text-2xl font-medium text-white active:brightness-90"
            onClick={() => void answer(true)}
          >
            <Icon name="check" className="h-8 w-8" />
            {t('checkin.ok')}
          </button>
          <a
            href="tel:190"
            className="flex min-h-24 items-center justify-center gap-3 rounded-2xl bg-terracotta-dark px-4 py-3 text-center text-2xl font-medium text-white active:brightness-90"
            onClick={() => void answer(false)}
          >
            <Icon name="phone" className="h-8 w-8" />
            {t('checkin.help')}
          </a>
        </section>
      )}

      {state.phase === 'answered' && (
        <p role="status" className="text-lg">
          {state.ok ? t('checkin.thanks') : state.alertSent ? t('checkin.helpSent') : t('checkin.helpCall')}
        </p>
      )}
    </div>
  );
}
