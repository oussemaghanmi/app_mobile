import type { ExplainError, ExplainResult, ExplainedPoint } from './types';

interface Body {
  kind?: string;
  points?: unknown;
  prescription?: { display_name?: string; medication?: string };
  old_date?: string | null;
  document?: Record<string, unknown>;
  remaining?: number;
  error?: string;
}

const str = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** Un point n'est affiché que s'il porte sa citation d'origine : sans citation, il est écarté. */
const goodPoint = (p: unknown): p is ExplainedPoint => {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return str(o.passage_id) && str(o.section) && str(o.quote) && str(o.explanation);
};

/**
 * Réponse de la fonction → résultat d'écran. **Une réponse sans citation n'est jamais affichée** (#201) : un `answer` sans
 * aucun point citant la notice, ou sans la notice utilisée, devient « introuvable » (on ne montre pas un texte non sourcé).
 */
export function toResult(body: Body | null | undefined): ExplainResult {
  if (!body) return { kind: 'error', reason: 'unknown' };
  if (body.kind === 'alert' || body.kind === 'ask_doctor' || body.kind === 'not_found')
    return { kind: body.kind };
  if (body.kind !== 'answer') return { kind: 'error', reason: 'unknown' };
  const points = Array.isArray(body.points) ? body.points.filter(goodPoint) : [];
  const d = body.document;
  if (
    points.length === 0 ||
    !d ||
    !str(d.title) ||
    typeof d.version !== 'number' ||
    !str(d.document_date) ||
    !str(d.source)
  )
    return { kind: 'not_found' };
  return {
    kind: 'answer',
    points,
    displayName: body.prescription?.display_name ?? body.prescription?.medication ?? '',
    oldDate: body.old_date ?? null,
    notice: {
      title: d.title,
      version: d.version,
      documentDate: d.document_date,
      isExact: d.is_exact === true,
      source: d.source,
      sourceUrl: str(d.source_url) ? d.source_url : null,
      validatedBy: str(d.validated_by) ? d.validated_by : null,
      validatedAt: str(d.validated_at) ? d.validated_at : null,
    },
    remaining: typeof body.remaining === 'number' ? body.remaining : 0,
  };
}

const ERRORS: Record<string, ExplainError> = {
  daily_limit: 'daily_limit',
  not_configured: 'not_configured',
  consent_required: 'consent_required',
  busy: 'busy',
  not_found: 'not_found',
};
/** Erreur HTTP de la fonction (corps JSON `{ error }`) → raison affichable. */
export const toError = (body: Body | null | undefined): ExplainResult => ({
  kind: 'error',
  reason: (body?.error && ERRORS[body.error]) || 'unknown',
});

/**
 * Texte de la question à poser au médecin (#201) : à lire ou à copier, **aucun envoi automatique**. Le nom du médicament
 * et le dosage sont ceux de la prescription, recopiés tels quels.
 */
export function doctorQuestion(
  template: string,
  v: { medication: string; dosage: string; question: string },
): string {
  return template
    .replace('{{medication}}', v.medication)
    .replace('{{dosage}}', v.dosage)
    .replace('{{question}}', v.question.trim());
}
