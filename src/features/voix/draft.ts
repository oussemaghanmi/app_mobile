import type { Draft, ExtractFields, SaveOp, TodayIntake } from './types';

export const MAX_INTAKES = 12;

/** Brouillon à relire : les valeurs de la fonction, sous forme de texte modifiable ; ce que la fonction n'a pas proposé reste vide. */
export function toDraft(fields: ExtractFields, today: TodayIntake[]): Draft {
  const known = new Set(today.map((i) => i.id));
  const field = (f?: { value: number; evidence: string }) =>
    f ? { value: String(f.value), evidence: f.evidence } : null;
  return {
    pain: field(fields.pain),
    stools: field(fields.stools),
    mood: field(fields.mood),
    // une prise hors de la liste envoyée n'est jamais reprise, même si elle arrivait dans la réponse
    intakes: (fields.intakes ?? [])
      .filter((i) => known.has(i.intake_id))
      .map((i) => ({ id: i.intake_id, status: i.status, evidence: i.evidence })),
  };
}

export const isEmpty = (d: Draft) => !d.pain && !d.stools && !d.mood && d.intakes.length === 0;

const RANGES = { pain: [0, 10], stools: [0, 50], mood: [1, 5] } as const;
export type DraftField = keyof typeof RANGES;

/** Valeur entière dans la plage de la base (douleur 0–10, selles 0–50, humeur 1–5), sinon null. */
export function parseValue(field: DraftField, text: string): number | null {
  const s = text.trim();
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  const [lo, hi] = RANGES[field];
  return n >= lo && n <= hi ? n : null;
}

/** Champs dont la valeur n'est pas valide (le bouton « Enregistrer » reste inactif tant qu'il y en a). */
export function invalidFields(d: Draft): DraftField[] {
  return (['pain', 'stools', 'mood'] as const).filter(
    (f) => d[f] !== null && parseValue(f, d[f]!.value) === null,
  );
}

/**
 * Opérations à faire APRÈS confirmation : un relevé de symptômes (douleur et selles présentes seulement), l'humeur du jour,
 * l'état de chaque prise. La phrase n'est copiée dans les notes (visibles de l'équipe soignante) QUE si la personne a coché
 * la case, en le sachant (elle n'a de relevé où se poser que s'il y a une douleur ou des selles). Rien ne touche jamais
 * au journal privé.
 */
export function buildPlan(d: Draft, sentence: string, shareSentence: boolean): SaveOp[] {
  const ops: SaveOp[] = [];
  const pain = d.pain ? parseValue('pain', d.pain.value) : null;
  const stools = d.stools ? parseValue('stools', d.stools.value) : null;
  const note = shareSentence ? sentence.trim() || null : null;
  if (pain !== null || stools !== null) ops.push({ kind: 'symptom', pain, stools, notes: note });
  const mood = d.mood ? parseValue('mood', d.mood.value) : null;
  if (mood !== null) ops.push({ kind: 'mood', mood });
  for (const i of d.intakes) ops.push({ kind: 'intake', id: i.id, status: i.status });
  return ops;
}
