import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Icon } from '@/components/ui/Icon';
import { buildPlan, invalidFields, type DraftField } from '../draft';
import { runPlan } from '../plan';
import type { Draft, SaveOp, TodayIntake } from '../types';

const RANGE: Record<DraftField, [number, number]> = { pain: [0, 10], stools: [0, 50], mood: [1, 5] };
const LABEL: Record<DraftField, string> = {
  pain: 'journal.symptoms.pain',
  stools: 'journal.symptoms.stools',
  mood: 'tracking.mood',
};

interface Props {
  initial: Draft;
  sentence: string;
  intakes: TodayIntake[];
  /** Exécute UNE opération confirmée (voir api.executeOp). */
  execute: (op: SaveOp) => Promise<void>;
  /** Garde sur le téléphone les opérations confirmées que la connexion perdue empêche d'enregistrer (voir queue.ts). */
  queue?: (ops: SaveOp[]) => void;
}

/**
 * La proposition (#197) : chaque valeur avec les mots de la phrase qui la justifient, modifiable ou retirable. RIEN n'est
 * enregistré avant « Enregistrer ». La phrase n'est copiée dans les notes partagées avec l'équipe soignante que si la
 * personne coche la case, en le sachant. Étiquette « généré par une IA » et « Pourquoi je vois ça ? ».
 */
const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

export function ProposalForm({ initial, sentence, intakes, execute, queue }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(initial);
  const [share, setShare] = useState(false);
  const [done, setDone] = useState(0);
  const [status, setStatus] = useState<'idle' | 'busy' | 'saved' | 'queued' | 'error'>('idle');
  const [why, setWhy] = useState(false);
  const whyId = useId();

  const invalid = invalidFields(draft);
  const plan = buildPlan(draft, sentence, share);
  const canShare = !!draft.pain || !!draft.stools;
  const label = (id: string) => {
    const i = intakes.find((x) => x.id === id);
    return i ? `${i.medication} · ${i.time}` : id;
  };

  const save = async () => {
    // Hors connexion : la saisie confirmée est gardée sur le téléphone, puis enregistrée au retour du réseau.
    if (!isOnline() && queue) {
      queue(plan.slice(done));
      setStatus('queued');
      return;
    }
    setStatus('busy');
    // En cas d'échec, « Réessayer » repart de la première opération non terminée : jamais deux fois la même.
    const outcome = await runPlan(plan, execute, done);
    setDone(outcome.done);
    if (outcome.failed && !isOnline() && queue) {
      // La connexion s'est perdue pendant l'enregistrement : seul le reste est mis en file, jamais ce qui est déjà enregistré.
      queue(plan.slice(outcome.done));
      setStatus('queued');
      return;
    }
    setStatus(outcome.failed ? 'error' : 'saved');
  };

  if (status === 'queued')
    return (
      <section className="card flex flex-col gap-2" aria-labelledby="voice-queued">
        <h2 id="voice-queued" role="status">
          {t('voice.queued')}
        </h2>
        <p className="text-sm text-ink/80">{t('voice.queuedHelp')}</p>
        <Link to="/patient/journal" className="btn inline-flex min-h-11 items-center self-start">
          {t('voice.backToJournal')}
        </Link>
      </section>
    );

  if (status === 'saved')
    return (
      <section className="card flex flex-col gap-2" aria-labelledby="voice-saved">
        <h2 id="voice-saved" role="status">
          {t('voice.saved')}
        </h2>
        <Link to="/patient/journal" className="btn inline-flex min-h-11 items-center self-start">
          {t('voice.backToJournal')}
        </Link>
      </section>
    );

  const numberField = (f: DraftField) => {
    const v = draft[f];
    if (!v) return null;
    const bad = invalid.includes(f);
    const [lo, hi] = RANGE[f];
    return (
      <li key={f} className="flex flex-col gap-1 rounded-xl bg-sage/5 p-3">
        <label className="flex items-center justify-between gap-3 font-medium">
          {t(LABEL[f])}
          <input
            inputMode="numeric"
            className="input w-24 text-center"
            value={v.value}
            aria-invalid={bad}
            onChange={(e) => setDraft((d) => ({ ...d, [f]: { ...v, value: e.target.value } }))}
          />
        </label>
        {bad && (
          <p role="alert" className="text-sm text-terracotta-dark">
            {t('voice.invalid', { min: lo, max: hi })}
          </p>
        )}
        <p className="text-sm text-ink/80">
          {t('voice.evidence')} <q dir="auto">{v.evidence}</q>
        </p>
        <button
          type="button"
          className="min-h-11 self-start text-sm text-terracotta-dark underline"
          aria-label={t('voice.removeField', { field: t(LABEL[f]) })}
          onClick={() => setDraft((d) => ({ ...d, [f]: null }))}
        >
          {t('voice.remove')}
        </button>
      </li>
    );
  };

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="voice-proposal">
      <div className="flex flex-col items-start gap-1">
        <h2 id="voice-proposal">{t('voice.proposalTitle')}</h2>
        <span className="rounded-full bg-sage/15 px-2 py-0.5 text-xs text-sage-dark">
          {t('voice.aiBadge')}
        </span>
      </div>
      <p className="text-sm text-ink/80">{t('voice.proposalHelp')}</p>
      <ul className="flex flex-col gap-2">
        {numberField('pain')}
        {numberField('stools')}
        {numberField('mood')}
        {draft.intakes.map((i) => (
          <li key={i.id} className="flex flex-col gap-1 rounded-xl bg-sage/5 p-3">
            <label className="flex items-center justify-between gap-3 font-medium">
              <bdi>{label(i.id)}</bdi>
              <select
                className="input w-40"
                value={i.status}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    intakes: d.intakes.map((x) =>
                      x.id === i.id ? { ...x, status: e.target.value as 'taken' | 'skipped' } : x,
                    ),
                  }))
                }
              >
                <option value="taken">{t('voice.taken')}</option>
                <option value="skipped">{t('voice.skipped')}</option>
              </select>
            </label>
            <p className="text-sm text-ink/80">
              {t('voice.evidence')} <q dir="auto">{i.evidence}</q>
            </p>
            <button
              type="button"
              className="min-h-11 self-start text-sm text-terracotta-dark underline"
              aria-label={t('voice.removeField', { field: label(i.id) })}
              onClick={() => setDraft((d) => ({ ...d, intakes: d.intakes.filter((x) => x.id !== i.id) }))}
            >
              {t('voice.remove')}
            </button>
          </li>
        ))}
      </ul>

      {canShare && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0 accent-sage-dark"
            checked={share}
            onChange={(e) => setShare(e.target.checked)}
          />
          {t('voice.shareSentence')}
        </label>
      )}

      {plan.length === 0 && <p className="text-sm text-ink/70">{t('voice.nothingToSave')}</p>}
      {status === 'error' && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('voice.saveError')}
        </p>
      )}
      <button
        type="button"
        className="btn self-start"
        disabled={status === 'busy' || plan.length === 0 || invalid.length > 0}
        onClick={() => void save()}
      >
        {status === 'error' ? t('common.retry') : t('voice.save')}
      </button>

      {/* TODO(validation-médicale) : relire ces textes avec l'équipe soignante. */}
      <p role="note" className="flex gap-2 text-sm text-ink/80">
        <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-sage-dark" />
        <span>{t('voice.warning')}</span>
      </p>
      <button
        type="button"
        className="min-h-11 self-start rounded-full border border-sage px-3 text-sm text-sage-dark"
        aria-expanded={why}
        aria-controls={whyId}
        onClick={() => setWhy((w) => !w)}
      >
        {t('voice.why')}
      </button>
      {why && (
        <section
          id={whyId}
          aria-label={t('voice.whyTitle')}
          className="flex flex-col gap-2 rounded-xl bg-sage/10 p-3 text-sm"
        >
          <p>{t('voice.whyData')}</p>
          <p>{t('voice.whyMethod')}</p>
          <p>{t('voice.whyLimits')}</p>
        </section>
      )}
    </section>
  );
}
