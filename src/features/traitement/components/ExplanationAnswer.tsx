import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui/Icon';
import { useTreatmentFormat } from '../format';
import type { ExplainResult } from '../types';

type Answer = Extract<ExplainResult, { kind: 'answer' }>;

/**
 * Réponse de « Mon traitement expliqué » (#201) : chaque point montre l'extrait français d'origine, TOUJOURS visible,
 * en `dir="ltr" lang="fr"` même dans une interface arabe, et l'explication dans la langue de l'interface. La source
 * (document, version, date, validateur) accompagne toujours la réponse ; étiquette « IA » et avertissement permanents.
 */
export function ExplanationAnswer({ answer }: { answer: Answer }) {
  const { t } = useTranslation();
  const { date } = useTreatmentFormat();
  const [open, setOpen] = useState(false);
  const whyId = useId();
  const n = answer.notice;
  return (
    <section className="card flex flex-col gap-3" aria-labelledby="answer-title">
      <div className="flex flex-col items-start gap-1">
        <h2 id="answer-title">{t('treatments.pointsTitle')}</h2>
        <span className="rounded-full bg-sage/15 px-2 py-0.5 text-xs text-sage-dark">
          {t('treatments.aiBadge')}
        </span>
      </div>
      {answer.oldDate && (
        <p className="font-medium">{t('treatments.prescriptionOf', { date: date(answer.oldDate) })}</p>
      )}
      <ul className="flex flex-col gap-3">
        {answer.points.map((p) => (
          <li key={`${p.passage_id}|${p.quote}`} className="flex flex-col gap-1">
            <p>{p.explanation}</p>
            <figure className="m-0 rounded-xl bg-sage/10 p-3 text-sm">
              <figcaption className="text-xs text-ink/70">
                {t('treatments.quoteLabel')} · {p.section}
              </figcaption>
              <blockquote dir="ltr" lang="fr" className="m-0 mt-1 text-start">
                {p.quote}
              </blockquote>
            </figure>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1 text-sm text-ink/80">
        <p>
          {t('treatments.noticeUsed', { title: n.title, version: n.version, date: date(n.documentDate) })}
        </p>
        {!n.isExact && <p className="font-medium">{t('treatments.closest')}</p>}
        <p>{t('treatments.source', { source: n.source })}</p>
        {n.validatedBy && n.validatedAt && (
          <p>{t('treatments.validated', { by: n.validatedBy, date: date(n.validatedAt) })}</p>
        )}
      </div>
      {/* TODO(validation-médicale) : relire cet avertissement avec l'équipe soignante. */}
      <p role="note" className="flex gap-2 text-sm text-ink/80">
        <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-sage-dark" />
        <span>{t('treatments.warning')}</span>
      </p>
      <button
        type="button"
        className="min-h-11 self-start rounded-full border border-sage px-3 text-sm text-sage-dark"
        aria-expanded={open}
        aria-controls={whyId}
        onClick={() => setOpen((o) => !o)}
      >
        {t('treatments.why')}
      </button>
      {open && (
        <section
          id={whyId}
          aria-label={t('treatments.whyTitle')}
          className="flex flex-col gap-2 rounded-xl bg-sage/10 p-3 text-sm"
        >
          <p>{t('treatments.whyData')}</p>
          <p>{t('treatments.whyMethod')}</p>
          <p>{t('treatments.whyLimits')}</p>
        </section>
      )}
    </section>
  );
}
