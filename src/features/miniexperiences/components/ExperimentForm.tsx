import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { addDays } from '../schedule';
import { todayInTunis } from '@/lib/dates';
import * as api from '../api';
import { HABITS, OUTCOMES, type Experiment, type Habit, type Outcome } from '../types';

const PERIOD_CHOICES = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const BLOCK_CHOICES = [1, 2, 3, 4];
/** Premier jour de chaque période non compté : valeur par défaut de la base (migration 0024). */
const OUTCOME_LABEL = { pain: 'tracking.pain', stools: 'tracking.stools', mood: 'tracking.mood' } as const;

/** Création d'une mini-expérience (#175) : habitude de vie de la liste fermée, critère suivi, début, durée. */
export function ExperimentForm({ onCreated }: { onCreated: (e: Experiment) => void }) {
  const { t } = useTranslation();
  const today = todayInTunis();
  const [habit, setHabit] = useState<Habit>('sleep_routine');
  const [outcome, setOutcome] = useState<Outcome>('pain');
  const [start, setStart] = useState(addDays(today, 1));
  const [periodDays, setPeriodDays] = useState(7);
  const [blocks, setBlocks] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const periods = blocks * 2;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!start || start < today) return setError(t('experiments.startError'));
    setBusy(true);
    try {
      onCreated(await api.createExperiment({ habit, outcome, start, periodDays, blocks }));
    } catch {
      setError(t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const radio = 'flex min-h-11 items-center gap-3';

  return (
    <form onSubmit={submit} noValidate className="card flex flex-col gap-4">
      <div role="radiogroup" aria-labelledby="exp-habit" className="flex flex-col">
        <span id="exp-habit" className="text-sm font-medium">
          {t('experiments.habitLabel')}
        </span>
        {HABITS.map((h) => (
          <label key={h} className={radio}>
            <input
              type="radio"
              name="habit"
              className="h-5 w-5 accent-sage-dark"
              checked={habit === h}
              onChange={() => setHabit(h)}
            />
            {t(`experiments.habits.${h}`)}
          </label>
        ))}
        {habit === 'smoking_stop' && (
          // TODO(validation-médicale) : relire cette note avec l'équipe soignante.
          <p role="note" className="mt-1 text-sm text-terracotta-dark">
            {t('experiments.smokingNote')}
          </p>
        )}
      </div>

      <div role="radiogroup" aria-labelledby="exp-outcome" className="flex flex-col">
        <span id="exp-outcome" className="text-sm font-medium">
          {t('experiments.outcomeLabel')}
        </span>
        {OUTCOMES.map((o) => (
          <label key={o} className={radio}>
            <input
              type="radio"
              name="outcome"
              className="h-5 w-5 accent-sage-dark"
              checked={outcome === o}
              onChange={() => setOutcome(o)}
            />
            {t(OUTCOME_LABEL[o])}
          </label>
        ))}
      </div>

      <label className="flex flex-col gap-1 text-sm font-medium">
        {t('experiments.startLabel')}
        <input
          type="date"
          min={today}
          className="input min-h-11"
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </label>

      <label className="flex flex-col gap-1 text-sm font-medium">
        {t('experiments.periodLabel')}
        <select
          className="input min-h-11"
          value={periodDays}
          onChange={(e) => setPeriodDays(Number(e.target.value))}
        >
          {PERIOD_CHOICES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-sm font-medium">
        {t('experiments.blocksLabel')}
        <select className="input min-h-11" value={blocks} onChange={(e) => setBlocks(Number(e.target.value))}>
          {BLOCK_CHOICES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>

      <p className="text-sm text-ink/80">
        {t('experiments.summary', { periods, days: periodDays, total: periods * periodDays })}
      </p>
      {error && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {error}
        </p>
      )}
      <button className="btn" disabled={busy}>
        {t('experiments.create')}
      </button>
    </form>
  );
}
