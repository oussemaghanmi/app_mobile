import { toError, toResult } from './result';

describe('toResult', () => {
  it('proposition avec les champs et le nombre d’appels restants', () => {
    expect(toResult({ empty: false, fields: { pain: { value: 5, evidence: 'p' } }, remaining: 7 })).toEqual({
      kind: 'proposal',
      fields: { pain: { value: 5, evidence: 'p' } },
      remaining: 7,
    });
  });
  it('rien d’extrait : « vide », jamais une erreur', () => {
    expect(toResult({ empty: true, fields: {} })).toEqual({ kind: 'empty' });
    expect(toResult({ empty: false, fields: {}, remaining: 3 })).toEqual({ kind: 'empty' });
    expect(toResult({ fields: { intakes: [] } })).toEqual({ kind: 'empty' });
  });
  it('corps absent ou invalide : erreur', () => {
    expect(toResult(null)).toEqual({ kind: 'error', reason: 'unknown' });
    expect(toResult(undefined)).toEqual({ kind: 'error', reason: 'unknown' });
  });
});

describe('toError', () => {
  it('raisons connues, sinon inconnue', () => {
    expect(toError({ error: 'daily_limit' })).toEqual({ kind: 'error', reason: 'daily_limit' });
    expect(toError({ error: 'not_configured' })).toEqual({ kind: 'error', reason: 'not_configured' });
    expect(toError({ error: 'busy' })).toEqual({ kind: 'error', reason: 'busy' });
    expect(toError({ error: 'upstream' })).toEqual({ kind: 'error', reason: 'unknown' });
    expect(toError(null)).toEqual({ kind: 'error', reason: 'unknown' });
  });
});
