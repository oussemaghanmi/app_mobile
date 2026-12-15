import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { MedicalNotice } from '@/components/ui/MedicalNotice';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useAuth } from '@/features/auth/AuthProvider';
import { useFeatureConsent } from '@/features/consentements/hooks';
import { executeOp, extractDay } from '../api';
import { queueOps } from '../queue';
import { isEmpty, toDraft } from '../draft';
import { useTodayIntakes } from '../hooks';
import type { Draft, ExtractResult, TodayIntake } from '../types';
import { ProposalForm } from './ProposalForm';

const MAX_TEXT = 2000;

/**
 * « Dites votre journée » (#197), première tranche : la personne ÉCRIT sa journée (le micro du clavier du téléphone
 * convient) ; le micro de CrohnCare et le choix des langues de dictée attendent l'essai sur téléphones (#195). Consentement
 * d'abord (éteint par défaut). La fonction ne fait que PROPOSER ; rien n'est enregistré avant la confirmation.
 */
export default function VoiceScreen() {
  const { t, i18n } = useTranslation();
  const { profile } = useAuth();
  const intakes = useTodayIntakes();
  const consent = useFeatureConsent(profile?.id, 'day_extraction');
  const enabled = consent.enabled;
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ExtractResult | null>(null);
  const [sent, setSent] = useState<{ sentence: string; intakes: TodayIntake[]; draft: Draft | null } | null>(
    null,
  );
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (!profile) return null;

  const manual = (
    <Link to="/patient/journal" className="min-h-11 self-start text-sm font-medium underline">
      {t('voice.manual')}
    </Link>
  );

  const submit = async () => {
    const sentence = text.trim();
    if (!sentence || loading) return;
    const today = intakes.data ?? [];
    setLoading(true);
    setResult(null);
    setSent(null);
    try {
      const r = await extractDay(sentence, i18n.language, today);
      setResult(r);
      if (r.kind === 'proposal') setSent({ sentence, intakes: today, draft: toDraft(r.fields, today) });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader title={t('voice.title')} subtitle={t('voice.subtitle')} backTo="/patient/journal" />
      <MedicalNotice />

      {!consent.ready && !enabled ? (
        <p role="status" aria-live="polite" className="p-4 text-center text-ink/70">
          {t('common.loading')}
        </p>
      ) : !enabled ? (
        <section className="card flex flex-col gap-3" aria-labelledby="voice-consent">
          <h2 id="voice-consent">{t('voice.consentTitle')}</h2>
          {/* TODO(validation-médicale) : relire ce texte de consentement avec l'équipe soignante et un juriste (#69). */}
          <ul className="flex list-disc flex-col gap-1 ps-5 text-sm text-ink/80">
            <li>{t('voice.consentSent')}</li>
            <li>{t('voice.consentNever')}</li>
            <li>{t('voice.consentKept')}</li>
            <li>{t('voice.consentKeyboard')}</li>
          </ul>
          <button type="button" className="btn self-start" onClick={() => void consent.set(true)}>
            {t('voice.accept')}
          </button>
          {consent.error && (
            <p role="alert" className="text-sm text-terracotta-dark">
              {t('consent.saveError')}
            </p>
          )}
          {manual}
        </section>
      ) : !online ? (
        <section className="card flex flex-col gap-2" role="note">
          <p>{t('voice.offline')}</p>
          {manual}
        </section>
      ) : (
        <>
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <label htmlFor="voice-text" className="font-medium">
              {t('voice.label')}
            </label>
            <textarea
              id="voice-text"
              className="input min-h-28"
              dir="auto"
              maxLength={MAX_TEXT}
              aria-describedby="voice-hint"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <p id="voice-hint" className="text-sm text-ink/70">
              {t('voice.hint')}
            </p>
            <button type="submit" className="btn self-start" disabled={loading || !text.trim()}>
              {t('voice.propose')}
            </button>
          </form>
          <div role="status" aria-live="polite">
            {loading && <p className="text-ink/70">{t('voice.loading')}</p>}
          </div>
          {result?.kind === 'empty' && (
            <section className="card flex flex-col gap-2" role="note">
              <p>{t('voice.empty')}</p>
              {manual}
            </section>
          )}
          {result?.kind === 'error' && (
            <section className="card flex flex-col gap-2" role="alert">
              <p>{t(`voice.errors.${result.reason}`)}</p>
              {manual}
            </section>
          )}
          {result?.kind === 'proposal' && sent?.draft && !isEmpty(sent.draft) && (
            <ProposalForm
              key={sent.sentence}
              initial={sent.draft}
              sentence={sent.sentence}
              intakes={sent.intakes}
              execute={(op) => executeOp(op, profile.id)}
              queue={(ops) => queueOps(profile.id, ops)}
            />
          )}
        </>
      )}
    </div>
  );
}
