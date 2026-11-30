import { doctorQuestion, toError, toResult } from './result';

const doc = {
  title: 'Notice',
  version: 2,
  document_date: '2024-01-01',
  is_exact: true,
  source: 'Démonstration',
  source_url: null,
  validated_by: 'Pharmacien·ne',
  validated_at: '2024-01-05T10:00:00Z',
};
const point = {
  passage_id: 'p',
  section: 'Comment prendre',
  quote: 'Avalez le comprimé',
  explanation: 'Avalez-le.',
};
const answer = (over: Record<string, unknown> = {}) => ({
  kind: 'answer',
  points: [point],
  prescription: { display_name: 'Exemplium (إكزمبليوم)', medication: 'Exemplium' },
  old_date: null,
  document: doc,
  remaining: 7,
  ...over,
});

describe('toResult', () => {
  it('réponse complète : points, notice avec validateur, nom affiché', () => {
    const r = toResult(answer());
    expect(r).toMatchObject({
      kind: 'answer',
      displayName: 'Exemplium (إكزمبليوم)',
      oldDate: null,
      remaining: 7,
    });
    if (r.kind === 'answer')
      expect(r.notice).toEqual({
        title: 'Notice',
        version: 2,
        documentDate: '2024-01-01',
        isExact: true,
        source: 'Démonstration',
        sourceUrl: null,
        validatedBy: 'Pharmacien·ne',
        validatedAt: '2024-01-05T10:00:00Z',
      });
  });
  it('ancienne ordonnance : date et « version la plus proche » conservées', () => {
    const r = toResult(answer({ old_date: '2023-06-01', document: { ...doc, is_exact: false } }));
    expect(r).toMatchObject({ kind: 'answer', oldDate: '2023-06-01' });
    if (r.kind === 'answer') expect(r.notice.isExact).toBe(false);
  });
  it('une réponse sans citation n’est JAMAIS affichée : introuvable', () => {
    expect(toResult(answer({ points: [] }))).toEqual({ kind: 'not_found' });
    expect(toResult(answer({ points: [{ ...point, quote: '' }] }))).toEqual({ kind: 'not_found' });
    expect(toResult(answer({ points: [{ ...point, quote: '   ' }] }))).toEqual({ kind: 'not_found' });
    expect(toResult(answer({ points: [{ ...point, passage_id: undefined }] }))).toEqual({
      kind: 'not_found',
    });
    expect(toResult(answer({ points: 'x' }))).toEqual({ kind: 'not_found' });
  });
  it('un point sans citation est écarté, les autres restent', () => {
    const r = toResult(answer({ points: [{ ...point, quote: '' }, point] }));
    expect(r.kind === 'answer' && r.points).toHaveLength(1);
  });
  it('sans notice (titre, version, date, source) : introuvable, jamais un texte non sourcé', () => {
    expect(toResult(answer({ document: undefined }))).toEqual({ kind: 'not_found' });
    expect(toResult(answer({ document: { ...doc, source: '' } }))).toEqual({ kind: 'not_found' });
    expect(toResult(answer({ document: { ...doc, version: 'x' } }))).toEqual({ kind: 'not_found' });
  });
  it('sans validateur : la réponse reste affichée, le validateur est nul', () => {
    const r = toResult(answer({ document: { ...doc, validated_by: null, validated_at: null } }));
    expect(r.kind === 'answer' && r.notice.validatedBy).toBeNull();
  });
  it('réponses fixes de la fonction', () => {
    for (const kind of ['alert', 'ask_doctor', 'not_found'] as const)
      expect(toResult({ kind, message: 'x' } as never)).toEqual({ kind });
  });
  it('corps absent ou inconnu : erreur', () => {
    expect(toResult(null)).toEqual({ kind: 'error', reason: 'unknown' });
    expect(toResult({ kind: 'autre' })).toEqual({ kind: 'error', reason: 'unknown' });
  });
});

describe('toError', () => {
  it('raisons connues, sinon inconnue', () => {
    expect(toError({ error: 'daily_limit' })).toEqual({ kind: 'error', reason: 'daily_limit' });
    expect(toError({ error: 'not_configured' })).toEqual({ kind: 'error', reason: 'not_configured' });
    expect(toError({ error: 'busy' })).toEqual({ kind: 'error', reason: 'busy' });
    expect(toError({ error: 'not_found' })).toEqual({ kind: 'error', reason: 'not_found' });
    expect(toError({ error: 'x' })).toEqual({ kind: 'error', reason: 'unknown' });
    expect(toError(null)).toEqual({ kind: 'error', reason: 'unknown' });
  });
});

describe('doctorQuestion', () => {
  it('recopie médicament, dosage et question tels quels', () => {
    expect(
      doctorQuestion('À propos de {{medication}} ({{dosage}}) : {{question}}', {
        medication: 'Exemplium',
        dosage: '1 comprimé',
        question: '  Puis-je arrêter ?  ',
      }),
    ).toBe('À propos de Exemplium (1 comprimé) : Puis-je arrêter ?');
  });
});
