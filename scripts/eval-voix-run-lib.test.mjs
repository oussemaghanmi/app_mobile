import { describe, expect, it } from 'vitest';
import { buildRequest, runAll, toOutput } from './eval-voix-run-lib.mjs';

const ctx = [{ id: 'i-matin', medication: 'Exemplium', time: '08:00' }];
const phrase = (id, text = 'x') => ({ id, text, intakes: ctx });

describe('buildRequest', () => {
  it('langue déduite du préfixe, texte et prises du corpus', () => {
    expect(buildRequest(phrase('ar-03', 'نص'))).toEqual({ lang: 'ar', text: 'نص', intakes: ctx });
    expect(buildRequest(phrase('tn-01')).lang).toBe('tn');
  });
  it('préfixe inconnu : erreur (jamais de langue devinée)', () => {
    expect(() => buildRequest(phrase('xx-01'))).toThrow(/langue inconnue/);
  });
});

describe('toOutput', () => {
  it('convertit les champs validés de la fonction', () => {
    const r = toOutput('fr-01', {
      empty: false,
      fields: {
        pain: { value: 5, evidence: 'a' },
        intakes: [{ intake_id: 'i-matin', status: 'taken', evidence: 'b' }],
      },
    });
    expect(r).toEqual({
      id: 'fr-01',
      extracted: { pain: 5, stools: null, mood: null, intakes: [{ intake_id: 'i-matin', status: 'taken' }] },
    });
  });
  it('réponse vide : « empty », sans preuve ni texte', () => {
    expect(toOutput('fr-02', { empty: true, fields: {} })).toEqual({ id: 'fr-02', empty: true });
    expect(toOutput('fr-03', {})).toEqual({ id: 'fr-03', empty: true });
  });
});

describe('runAll', () => {
  const ok = { status: 200, body: { empty: false, fields: { pain: { value: 1, evidence: 'e' } } } };
  it('une sortie par phrase, dans l’ordre', async () => {
    const r = await runAll([phrase('fr-01'), phrase('fr-02')], async () => ok);
    expect(r.sorties.map((s) => s.id)).toEqual(['fr-01', 'fr-02']);
    expect(r.errors).toEqual([]);
    expect(r.notRun).toEqual([]);
  });
  it('plafond quotidien (429) : la série s’arrête, les phrases restantes sont listées', async () => {
    let n = 0;
    const r = await runAll([phrase('fr-01'), phrase('fr-02'), phrase('fr-03')], async () =>
      ++n > 1 ? { status: 429, body: { error: 'daily_limit' } } : ok,
    );
    expect(r.sorties.map((s) => s.id)).toEqual(['fr-01']);
    expect(r.notRun).toEqual(['fr-02', 'fr-03']);
    expect(n).toBe(2);
  });
  it('autre erreur : notée, jamais comptée comme une réponse vide, la série continue', async () => {
    let n = 0;
    const r = await runAll([phrase('fr-01'), phrase('fr-02')], async () =>
      ++n === 1 ? { status: 502, body: { error: 'upstream' } } : ok,
    );
    expect(r.errors).toEqual([{ id: 'fr-01', status: 502, error: 'upstream' }]);
    expect(r.sorties.map((s) => s.id)).toEqual(['fr-02']);
  });
});
