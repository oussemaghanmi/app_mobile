import type { ExtractError, ExtractFields, ExtractResult } from './types';

interface Body {
  empty?: boolean;
  fields?: ExtractFields;
  remaining?: number;
  error?: string;
}

/** Réponse de la fonction → résultat d'écran. Une réponse vide ou sans aucun champ est « rien trouvé », jamais une erreur. */
export function toResult(body: Body | null | undefined): ExtractResult {
  if (!body || typeof body !== 'object') return { kind: 'error', reason: 'unknown' };
  const f = body.fields ?? {};
  if (body.empty || (!f.pain && !f.stools && !f.mood && !(f.intakes && f.intakes.length)))
    return { kind: 'empty' };
  return { kind: 'proposal', fields: f, remaining: typeof body.remaining === 'number' ? body.remaining : 0 };
}

const ERRORS: Record<string, ExtractError> = {
  daily_limit: 'daily_limit',
  not_configured: 'not_configured',
  consent_required: 'consent_required',
  busy: 'busy',
};
export const toError = (body: Body | null | undefined): ExtractResult => ({
  kind: 'error',
  reason: (body?.error && ERRORS[body.error]) || 'unknown',
});
