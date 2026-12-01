import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { AsyncView } from '@/components/AsyncView';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { MedicalNotice } from '@/components/ui/MedicalNotice';
import { useAuth } from '@/features/auth/AuthProvider';
import { useFeatureConsent } from '@/features/consentements/hooks';
import { askExplanation } from '../api';
import { useTreatments } from '../hooks';
import { findTreatment } from '../list';
import { doctorQuestion } from '../result';
import type { ExplainResult, Treatment } from '../types';
import { ExplanationAnswer } from './ExplanationAnswer';
import { useTreatmentFormat } from '../format';

const QUESTIONS = ['q1', 'q2', 'q3'] as const;

/**
 * Détail d'un traitement, actuel ou ancien (#201) : les valeurs enregistrées (jamais le modèle), puis, si la personne a
 * activé la fonction et qu'elle est en ligne, des questions sur la notice. Question et réponse ne sont pas conservées :
 * elles vivent dans l'état de l'écran et disparaissent avec lui.
 */
export default function TreatmentDetail() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { profile } = useAuth();
  const state = useTreatments(profile?.id);
  const consent = useFeatureConsent(profile?.id, 'treatment_explanation');
  return (
    <div className="flex flex-col gap-4 p-4">
      <AsyncView state={state}>
        {(lists) => {
          const treatment = findTreatment(lists, id);
          return treatment ? (
            <Content treatment={treatment} enabled={consent.enabled} />
          ) : (
            <>
              <ScreenHeader title={t('treatments.title')} backTo="/patient/treatments" />
              <p role="alert">{t('treatments.errors.not_found')}</p>
            </>
          );
        }}
      </AsyncView>
    </div>
  );
}

function Content({ treatment: x, enabled }: { treatment: Treatment; enabled: boolean }) {
  const { t, i18n } = useTranslation();
  const { date, period, times } = useTreatmentFormat();
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState('');
  const [result, setResult] = useState<ExplainResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [doctorText, setDoctorText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;

  const ask = async (q: string) => {
    const text = q.trim();
    if (!text || loading) return;
    setAsked(text);
    setResult(null);
    setDoctorText(null);
    setLoading(true);
    try {
      setResult(await askExplanation(x, text, i18n.language));
    } finally {
      setLoading(false);
    }
  };

  const showDoctor = () =>
    setDoctorText(
      doctorQuestion(t('treatments.doctorTemplate'), {
        medication: x.medication,
        dosage: x.dosage,
        question: asked,
      }),
    );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(doctorText ?? '');
      setCopied(true);
    } catch {
      setCopied(false); // presse-papiers indisponible : le texte reste affiché, à lire ou à sélectionner
    }
  };
  const refusal =
    result?.kind === 'not_found' ? 'notFound' : result?.kind === 'ask_doctor' ? 'askDoctor' : null;

  return (
    <>
      <ScreenHeader title={x.medication} subtitle={t('treatments.recorded')} backTo="/patient/treatments" />
      <MedicalNotice />
      <section className="card flex flex-col gap-1" aria-label={t('treatments.recorded')}>
        {x.kind === 'older' && x.validFrom && (
          <p className="font-medium">{t('treatments.prescriptionOf', { date: date(x.validFrom) })}</p>
        )}
        {x.kind === 'stopped' && <p className="font-medium">{t('treatments.stoppedNote')}</p>}
        <p>
          {t('treatments.dosage', { dosage: '' })}
          <bdi>{x.dosage}</bdi>
        </p>
        <p>
          {t('treatments.times', { times: '' })}
          <bdi dir="ltr">{times(x)}</bdi>
        </p>
        <p className="text-sm text-ink/70">{period(x)}</p>
      </section>

      {!enabled ? (
        <p role="note" className="rounded-xl bg-terracotta/10 px-3 py-2 text-sm">
          {t('treatments.consentOffDetail')}{' '}
          <Link to="/patient/settings" className="font-medium underline">
            {t('treatments.openSettings')}
          </Link>
        </p>
      ) : !online ? (
        <p role="note" className="rounded-xl bg-ink/5 px-3 py-2 text-sm">
          {t('treatments.offline')}
        </p>
      ) : (
        <>
          <section aria-labelledby="suggested-title" className="flex flex-col gap-2">
            <h2 id="suggested-title">{t('treatments.suggested')}</h2>
            <ul className="flex flex-col gap-2">
              {QUESTIONS.map((k) => (
                <li key={k}>
                  <button
                    type="button"
                    className="min-h-11 w-full rounded-xl border border-sage px-3 py-2 text-start text-sage-dark disabled:opacity-50"
                    disabled={loading}
                    onClick={() => {
                      setQuestion('');
                      void ask(t(`treatments.${k}`));
                    }}
                  >
                    {t(`treatments.${k}`)}
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(question);
            }}
          >
            <label htmlFor="treatment-question" className="font-medium">
              {t('treatments.freeLabel')}
            </label>
            <textarea
              id="treatment-question"
              className="input min-h-24"
              maxLength={500}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <button type="submit" className="btn self-start" disabled={loading || !question.trim()}>
              {t('treatments.ask')}
            </button>
          </form>

          <div role="status" aria-live="polite">
            {loading && <p className="text-ink/70">{t('treatments.loading')}</p>}
          </div>

          {result?.kind === 'answer' && <ExplanationAnswer answer={result} />}
          {refusal && (
            <section className="card flex flex-col gap-3" role="alert">
              <p>{t(`treatments.${refusal}`)}</p>
              <button
                type="button"
                className="min-h-11 self-start rounded-xl border border-sage px-4 py-2 font-medium text-sage-dark"
                onClick={showDoctor}
              >
                {t('treatments.doctorButton')}
              </button>
            </section>
          )}
          {result?.kind === 'alert' && (
            <section className="rounded-2xl border-2 border-terracotta bg-terracotta/5 p-4" role="alert">
              <p className="font-medium">{t('treatments.alert')}</p>
              <a href="tel:190" className="btn mt-3 inline-flex items-center">
                {t('treatments.callSamu')}
              </a>
            </section>
          )}
          {result?.kind === 'error' && (
            <p role="alert" className="text-terracotta-dark">
              {t(`treatments.errors.${result.reason}`)}
            </p>
          )}
          {doctorText !== null && (
            <section aria-labelledby="doctor-title" className="card flex flex-col gap-2">
              <h2 id="doctor-title">{t('treatments.doctorTitle')}</h2>
              <p className="text-sm text-ink/70">{t('treatments.doctorHelp')}</p>
              <textarea
                className="input min-h-24"
                readOnly
                value={doctorText}
                aria-labelledby="doctor-title"
              />
              <button
                type="button"
                className="min-h-11 self-start rounded-xl border border-sage px-4 py-2 font-medium text-sage-dark"
                onClick={() => void copy()}
              >
                {t('treatments.copy')}
              </button>
              {copied && (
                <p role="status" className="text-sm text-sage-dark">
                  {t('treatments.copied')}
                </p>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}
