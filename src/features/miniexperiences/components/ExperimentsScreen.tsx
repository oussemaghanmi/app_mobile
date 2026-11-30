import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { AsyncView } from '@/components/AsyncView';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useExperiments } from '../hooks';
import { ExperimentForm } from './ExperimentForm';

const OUTCOME_LABEL = { pain: 'tracking.pain', stools: 'tracking.stools', mood: 'tracking.mood' } as const;
const STATUS_LABEL = {
  active: 'experiments.statusActive',
  completed: 'experiments.statusCompleted',
  stopped: 'experiments.statusStopped',
} as const;

/** Mes mini-expériences (#175) : liste, création. Jamais un médicament ; pas un avis médical. */
export default function ExperimentsScreen() {
  const { t } = useTranslation();
  const experiments = useExperiments();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader
        title={t('experiments.title')}
        subtitle={t('experiments.subtitle')}
        backTo="/patient/tracking"
      />
      {/* TODO(validation-médicale) : relire ces textes avec l'équipe soignante. */}
      <p role="note" className="rounded-xl bg-sage/10 px-3 py-2 text-sm text-ink/80">
        {t('experiments.notMedical')}
      </p>
      <p className="text-sm text-ink/80">{t('experiments.intro')}</p>

      <AsyncView state={experiments} isEmpty={(d) => d.length === 0} empty={t('experiments.empty')}>
        {(list) => (
          <ul className="flex flex-col gap-2">
            {list.map((e) => (
              <li key={e.id}>
                <Link to={`/patient/experiments/${e.id}`} className="card flex min-h-11 flex-col gap-0.5">
                  <span className="font-medium">{t(`experiments.habits.${e.habit}`)}</span>
                  <span className="text-sm text-ink/70">
                    {t(OUTCOME_LABEL[e.outcome])} · {t(STATUS_LABEL[e.status])}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </AsyncView>

      {adding ? (
        <ExperimentForm onCreated={(e) => navigate(`/patient/experiments/${e.id}`)} />
      ) : (
        <button className="btn" onClick={() => setAdding(true)}>
          {t('experiments.new')}
        </button>
      )}
    </div>
  );
}
