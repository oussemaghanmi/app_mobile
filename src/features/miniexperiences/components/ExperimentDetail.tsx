import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { todayInTunis } from '@/lib/dates';
import { intlLocale } from '@/lib/format';
import * as api from '../api';
import { useExperiment, useExperimentResult } from '../hooks';
import { endDateOf, periodsOf, stateOn } from '../schedule';
import type { Experiment, ExperimentResult } from '../types';

const OUTCOME_LABEL = { pain: 'tracking.pain', stools: 'tracking.stools', mood: 'tracking.mood' } as const;
type Pending = 'stop' | 'delete' | null;

/** Détail d'une mini-expérience (#175) : calendrier, consigne du jour, résultat avec son incertitude. */
export default function ExperimentDetail() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const exp = useExperiment(id);
  const today = todayInTunis();
  const experiment = exp.data ?? null;
  const state = experiment ? stateOn(experiment, today) : null;
  const [version, setVersion] = useState(0);
  const result = useExperimentResult(id, !!state && state.kind !== 'before', version);
  const [pending, setPending] = useState<Pending>(null);
  const [error, setError] = useState<string | null>(null);

  if (exp.loading && exp.data === undefined && !exp.error) {
    return (
      <p role="status" className="p-4 text-center text-ink/70">
        {t('common.loading')}
      </p>
    );
  }
  if (exp.error || !experiment || !state) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <ScreenHeader title={t('experiments.title')} backTo="/patient/experiments" />
        <p role="alert" className="text-terracotta-dark">
          {t('experiments.errors.loadFailed')}
        </p>
      </div>
    );
  }

  const locale = intlLocale(i18n.language);
  const date = (d: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(`${d}T00:00:00Z`),
    );

  const finish = async (status: 'completed' | 'stopped') => {
    setError(null);
    try {
      await api.setExperimentStatus(experiment.id, status);
      exp.reload();
      setVersion((v) => v + 1);
    } catch {
      setError(t('common.error'));
    }
  };
  const remove = async () => {
    setError(null);
    try {
      await api.deleteExperiment(experiment.id);
      navigate('/patient/experiments');
    } catch {
      setError(t('common.error'));
    }
  };

  const confirm = () => {
    const action = pending;
    setPending(null);
    if (action === 'stop') void finish('stopped');
    else if (action === 'delete') void remove();
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader
        title={t(`experiments.habits.${experiment.habit}`)}
        subtitle={`${t(OUTCOME_LABEL[experiment.outcome])} · ${t(`experiments.status${experiment.status === 'active' ? 'Active' : experiment.status === 'completed' ? 'Completed' : 'Stopped'}`)}`}
        backTo="/patient/experiments"
      />
      {/* TODO(validation-médicale) : relire ce texte avec l'équipe soignante. */}
      <p role="note" className="rounded-xl bg-sage/10 px-3 py-2 text-sm text-ink/80">
        {t('experiments.notMedical')}
      </p>
      {error && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {error}
        </p>
      )}

      <TodayCard experiment={experiment} state={state} date={date} />
      <Calendar experiment={experiment} date={date} />

      {result.data && <ResultCard experiment={experiment} result={result.data} />}

      <div className="flex flex-wrap gap-2">
        {experiment.status === 'active' && state.kind === 'after' && (
          <button className="btn" onClick={() => void finish('completed')}>
            {t('experiments.finish')}
          </button>
        )}
        {experiment.status === 'active' && state.kind !== 'after' && (
          <button className="btn min-h-11" onClick={() => setPending('stop')}>
            {t('experiments.stop')}
          </button>
        )}
        <button className="btn-danger min-h-11" onClick={() => setPending('delete')}>
          {t('experiments.delete')}
        </button>
      </div>

      {pending && (
        <ConfirmDialog
          open
          title={t(pending === 'stop' ? 'experiments.stopTitle' : 'experiments.deleteTitle')}
          description={t(pending === 'stop' ? 'experiments.stopText' : 'experiments.deleteText')}
          confirmLabel={t(pending === 'stop' ? 'experiments.stop' : 'experiments.delete')}
          onConfirm={confirm}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}

function TodayCard({
  experiment,
  state,
  date,
}: {
  experiment: Experiment;
  state: ReturnType<typeof stateOn>;
  date: (d: string) => string;
}) {
  const { t } = useTranslation();
  return (
    <section className="card flex flex-col gap-1" aria-live="polite">
      {state.kind === 'before' && <p>{t('experiments.todayBefore', { date: date(state.start) })}</p>}
      {state.kind === 'during' && (
        <>
          <p className="text-lg font-medium">
            {t(state.condition === 'with' ? 'experiments.todayWith' : 'experiments.todayWithout')}
          </p>
          {state.washout && <p className="text-sm text-ink/70">{t('experiments.todayWashout')}</p>}
        </>
      )}
      {state.kind === 'after' && <p>{t('experiments.todayAfter')}</p>}
      <p className="text-sm text-ink/70">
        {t('experiments.startsOn', { date: date(experiment.startDate) })} ·{' '}
        {t('experiments.endsOn', { date: date(endDateOf(experiment)) })}
      </p>
    </section>
  );
}

function Calendar({ experiment, date }: { experiment: Experiment; date: (d: string) => string }) {
  const { t } = useTranslation();
  return (
    <section className="card flex flex-col gap-2" aria-labelledby="exp-calendar">
      <h2 id="exp-calendar">{t('experiments.calendar')}</h2>
      <ul className="flex flex-col gap-1">
        {periodsOf(experiment).map((p) => (
          <li key={p.index} className="flex flex-col text-sm">
            <span>{t('experiments.period', { n: p.index + 1, from: date(p.from), to: date(p.to) })}</span>
            <span className="font-medium">
              {t(p.condition === 'with' ? 'experiments.with' : 'experiments.without')}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ResultCard({ experiment, result }: { experiment: Experiment; result: ExperimentResult }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const whyId = useId();
  const nf = (max: number) =>
    new Intl.NumberFormat(intlLocale(i18n.language), { maximumFractionDigits: max });
  const insufficient = result.verdict === 'insufficient';
  // Une estimation statistique n'est jamais « 100 % » ni « 0 % » : au-delà de 99 % ou sous 1 %, on le dit en toutes lettres.
  const percentText = (p: number) => {
    const percent = p * 100;
    if (percent > 99) return t('experiments.over', { value: nf(0).format(99) });
    if (percent < 1) return t('experiments.under', { value: nf(0).format(1) });
    return nf(1).format(percent);
  };
  return (
    <section className="card flex flex-col gap-2" aria-labelledby="exp-result">
      <div className="flex items-start justify-between gap-2">
        <h2 id="exp-result">{t('experiments.result')}</h2>
        <span className="shrink-0 rounded-full bg-sage/15 px-2 py-0.5 text-xs text-sage-dark">
          {t('experiments.badge')}
        </span>
      </div>
      {insufficient ? (
        <p>{t('experiments.insufficient', { with: result.nWith, without: result.nWithout })}</p>
      ) : (
        <>
          <p className="text-lg font-medium">{t(`experiments.${result.verdict}`)}</p>
          {result.meanWith !== null && result.meanWithout !== null && (
            <p className="text-sm">
              {t('experiments.means', {
                criterion: t(OUTCOME_LABEL[experiment.outcome]),
                with: nf(2).format(result.meanWith),
                without: nf(2).format(result.meanWithout),
                nWith: result.nWith,
                nWithout: result.nWithout,
              })}
            </p>
          )}
          {result.probBetter !== null && (
            <p className="text-sm text-ink/80">
              {t('experiments.probability', { percent: percentText(result.probBetter) })}
            </p>
          )}
        </>
      )}
      <button
        type="button"
        className="min-h-11 self-start rounded-full border border-sage px-3 text-sm text-sage-dark"
        aria-expanded={open}
        aria-controls={whyId}
        onClick={() => setOpen((o) => !o)}
      >
        {t('experiments.why')}
      </button>
      {open && (
        <section
          id={whyId}
          aria-label={t('experiments.whyTitle')}
          className="flex flex-col gap-2 rounded-xl bg-sage/10 p-3 text-sm"
        >
          <p>{t('experiments.whyData')}</p>
          <p>{t('experiments.whyMethod')}</p>
          <p>{t('experiments.whyLimits')}</p>
        </section>
      )}
    </section>
  );
}
