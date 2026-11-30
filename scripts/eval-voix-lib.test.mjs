import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  aggregateErrorRate,
  charErrorRate,
  classify,
  decide,
  normalizeText,
  renderReport,
  scoreExtraction,
  summarize,
  validateCorpus,
  wilsonUpper,
  wordErrorRate,
} from './eval-voix-lib.mjs';

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const GATES = { invented_max: 0.05, wrong_max: 0.05, missed_max: 0.3 };
const CTX = [
  { id: 'i-matin', medication: 'Exemplium', time: '08:00' },
  { id: 'i-soir', medication: 'Exemplium', time: '20:00' },
];
const phrase = (id, expected, intakes = CTX) => ({
  id,
  text: 'x',
  tags: [],
  intakes,
  expected: { pain: null, stools: null, mood: null, intakes: [], ...expected },
});

describe('normalizeText', () => {
  it('chiffres arabes orientaux, voyelles courtes, tatwil, hamza et ponctuation', () => {
    expect(normalizeText('الألم ٧ من ١٠.')).toBe('الالم 7 من 10');
    expect(normalizeText('أَخَذْتُ  الدواءَ؟')).toBe('اخذت الدواء');
    expect(normalizeText("Aujourd'hui, J'AI mal !")).toBe('aujourd hui j ai mal');
    expect(normalizeText(undefined)).toBe('');
  });
});

describe('taux d’erreur', () => {
  it('mots : identique, substitution, suppression, insertion, référence vide', () => {
    expect(wordErrorRate('a b c', 'a b c')).toEqual({ errors: 0, length: 3, rate: 0 });
    expect(wordErrorRate('a b c', 'a x c').errors).toBe(1);
    expect(wordErrorRate('a b c', 'a c').errors).toBe(1);
    expect(wordErrorRate('a b c', 'a b b c').errors).toBe(1);
    expect(wordErrorRate('', 'a').rate).toBeNull();
  });
  it('ignore la casse et la ponctuation (même normalisation des deux côtés)', () => {
    expect(wordErrorRate('Bonjour, ça va ?', 'bonjour ça va').errors).toBe(0);
  });
  it('caractères et agrégation pondérée par la longueur', () => {
    expect(charErrorRate('abcd', 'abxd').errors).toBe(1);
    const a = wordErrorRate('a b', 'a x');
    const b = wordErrorRate('c d e f', 'c d e f');
    expect(aggregateErrorRate([a, b])).toEqual({ errors: 1, length: 6, rate: 1 / 6 });
  });
});

describe('classify', () => {
  it('quatre cas', () => {
    expect(classify(null, null)).toBe('correct');
    expect(classify(0, 0)).toBe('correct');
    expect(classify(null, 3)).toBe('invented');
    expect(classify(4, null)).toBe('missed');
    expect(classify(4, 6)).toBe('wrong');
  });
  it('zéro est une vraie valeur, pas une absence', () => {
    expect(classify(0, null)).toBe('missed');
    expect(classify(null, 0)).toBe('invented');
  });
});

describe('scoreExtraction', () => {
  const phrases = [
    phrase('p1', { pain: 5, intakes: [{ intake_id: 'i-matin', status: 'taken' }] }),
    phrase('p2', {}),
  ];
  it('sorties parfaites : tout est exact', () => {
    const r = scoreExtraction(phrases, [
      {
        id: 'p1',
        extracted: {
          pain: 5,
          stools: null,
          mood: null,
          intakes: [{ intake_id: 'i-matin', status: 'taken' }],
        },
      },
      { id: 'p2', empty: true },
    ]);
    expect(r.slots.every((s) => s.kind === 'correct')).toBe(true);
    expect(r.slots).toHaveLength(2 * (3 + 2));
    expect(r.foreign).toBe(0);
  });
  it('classe invention, valeur fausse, manque et statut de prise faux', () => {
    const r = scoreExtraction(phrases, [
      { id: 'p1', extracted: { pain: 6, stools: 2, intakes: [{ intake_id: 'i-matin', status: 'skipped' }] } },
      { id: 'p2', extracted: { mood: 4 } },
    ]);
    const kind = (id, f) => r.slots.find((s) => s.id === id && s.field === f).kind;
    expect(kind('p1', 'pain')).toBe('wrong');
    expect(kind('p1', 'stools')).toBe('invented');
    expect(kind('p1', 'intake:i-matin')).toBe('wrong');
    expect(kind('p2', 'mood')).toBe('invented');
  });
  it('une prise attendue et absente est « manquée » ; une prise hors liste est comptée à part', () => {
    const r = scoreExtraction(phrases, [
      { id: 'p1', extracted: { pain: 5, intakes: [{ intake_id: 'inconnue', status: 'taken' }] } },
      { id: 'p2', empty: true },
    ]);
    expect(r.slots.find((s) => s.id === 'p1' && s.field === 'intake:i-matin').kind).toBe('missed');
    expect(r.foreign).toBe(1);
  });
  it('une phrase sans sortie est signalée, pas comptée comme exacte', () => {
    const r = scoreExtraction(phrases, [{ id: 'p1', empty: true }]);
    expect(r.missingOutputs).toEqual(['p2']);
    expect(r.slots.some((s) => s.id === 'p2')).toBe(false);
  });
});

describe('summarize', () => {
  it('taux avec leurs bons dénominateurs', () => {
    const slots = [
      { expected: null, got: null, kind: 'correct' },
      { expected: null, got: 3, kind: 'invented' },
      { expected: null, got: null, kind: 'correct' },
      { expected: null, got: null, kind: 'correct' },
      { expected: 4, got: 4, kind: 'correct' },
      { expected: 4, got: 6, kind: 'wrong' },
      { expected: 4, got: null, kind: 'missed' },
      { expected: 4, got: null, kind: 'missed' },
    ];
    const s = summarize({ slots, missingOutputs: [], foreign: 0 });
    expect(s.nullSlots).toBe(4);
    expect(s.valueSlots).toBe(4);
    expect(s.inventedRate).toBe(0.25);
    expect(s.wrongRate).toBe(0.25);
    expect(s.missedRate).toBe(0.5);
    expect(s.counts.correct).toBe(4);
    expect(s.accuracy).toBe(4 / 8);
  });
});

describe('wilsonUpper', () => {
  it('borne haute : sans erreur, il faut beaucoup de données pour passer sous 5 %', () => {
    expect(wilsonUpper(0, 60)).toBeGreaterThan(0.05);
    expect(wilsonUpper(0, 200)).toBeLessThan(0.05);
    expect(wilsonUpper(5, 100)).toBeGreaterThan(0.05);
    expect(wilsonUpper(0, 0)).toBe(1);
  });
});

describe('decide', () => {
  const base = (over) => ({
    nullSlots: 200,
    valueSlots: 200,
    counts: { correct: 0, invented: 0, wrong: 0, missed: 0 },
    foreign: 0,
    missingOutputs: [],
    ...over,
  });
  it('proposable : erreurs graves bornées avec assez de données', () => {
    expect(decide(base(), GATES).status).toBe('eligible');
  });
  it('inconcluant : aucun écart mais corpus trop petit', () => {
    const d = decide(base({ nullSlots: 40, valueSlots: 40 }), GATES);
    expect(d.status).toBe('inconclusive');
    expect(d.reasons.join()).toMatch(/corpus trop petit/);
  });
  it('non proposable : trop de valeurs inventées, fausses ou manquées', () => {
    expect(decide(base({ counts: { invented: 20, wrong: 0, missed: 0, correct: 0 } }), GATES).status).toBe(
      'not_eligible',
    );
    expect(decide(base({ counts: { invented: 0, wrong: 20, missed: 0, correct: 0 } }), GATES).status).toBe(
      'not_eligible',
    );
    expect(decide(base({ counts: { invented: 0, wrong: 0, missed: 100, correct: 0 } }), GATES).status).toBe(
      'not_eligible',
    );
  });
  it('non proposable : prise hors liste ou phrase sans sortie', () => {
    expect(decide(base({ foreign: 1 }), GATES).status).toBe('not_eligible');
    expect(decide(base({ missingOutputs: ['x'] }), GATES).status).toBe('not_eligible');
  });
  it('un échec franc l’emporte sur un résultat inconcluant', () => {
    const d = decide(
      base({ nullSlots: 40, valueSlots: 40, counts: { invented: 0, wrong: 10, missed: 0, correct: 0 } }),
      GATES,
    );
    expect(d.status).toBe('not_eligible');
  });
  it('aucune donnée : inconcluant', () => {
    expect(decide(base({ nullSlots: 0, valueSlots: 0 }), GATES).status).toBe('inconclusive');
  });
});

describe('corpus du dépôt (eval/voix)', () => {
  const files = ['fr', 'en', 'ar', 'darija'];
  for (const code of files)
    it(`phrases.${code}.json est valide`, () => {
      expect(validateCorpus(read(`eval/voix/phrases.${code}.json`))).toEqual([]);
    });
  it('l’arabe, le français et l’anglais comptent dans la décision ; le darija jamais', () => {
    for (const c of ['fr', 'en', 'ar'])
      expect(read(`eval/voix/phrases.${c}.json`).counted_in_decision).toBe(true);
    expect(read('eval/voix/phrases.darija.json').counted_in_decision).toBe(false);
  });
  it('les identifiants sont uniques sur l’ensemble des fichiers', () => {
    const ids = files.flatMap((c) => read(`eval/voix/phrases.${c}.json`).phrases.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('les deux exemples d’Amal sont dans le corpus darija, marqués sans engagement', () => {
    const tn = read('eval/voix/phrases.darija.json').phrases;
    expect(tn.filter((p) => p.tags.includes('user_example')).map((p) => p.text)).toEqual([
      'kharajt 5 marrat, wja3 fi bténi',
      'ma khdhitch dwéy el sbeh',
    ]);
  });
});

describe('validateCorpus (cas invalides)', () => {
  const ok = (extra = {}) => ({
    counted_in_decision: false,
    phrases: [{ id: 'a', text: 't', tags: [], intakes: CTX, expected: { pain: 1, intakes: [] }, ...extra }],
  });
  it('refuse identifiant en double, étiquette inconnue, valeur hors plage', () => {
    const dbl = ok();
    dbl.phrases.push({ ...dbl.phrases[0] });
    expect(validateCorpus(dbl).join()).toMatch(/double/);
    expect(validateCorpus(ok({ tags: ['inconnue'] })).join()).toMatch(/étiquette inconnue/);
    expect(validateCorpus(ok({ expected: { pain: 11 } })).join()).toMatch(/hors de 0–10/);
    expect(validateCorpus(ok({ expected: { mood: 0 } })).join()).toMatch(/hors de 1–5/);
    expect(validateCorpus(ok({ expected: { stools: 51 } })).join()).toMatch(/hors de 0–50/);
  });
  it('refuse une prise absente du contexte, un statut inconnu, « empty » avec des valeurs', () => {
    expect(
      validateCorpus(ok({ expected: { intakes: [{ intake_id: 'zzz', status: 'taken' }] } })).join(),
    ).toMatch(/absente du contexte/);
    expect(
      validateCorpus(ok({ expected: { intakes: [{ intake_id: 'i-soir', status: 'pending' }] } })).join(),
    ).toMatch(/inconnu/);
    expect(validateCorpus(ok({ tags: ['empty'], expected: { pain: 3 } })).join()).toMatch(/empty/);
  });
  it('une langue comptée doit contenir tous les pièges obligatoires', () => {
    const doc = ok();
    doc.counted_in_decision = true;
    expect(validateCorpus(doc).join()).toMatch(/piège obligatoire absent : negation/);
  });
});

describe('exemples fournis', () => {
  it('trois erreurs ajoutées à des sorties parfaites : 1 inventée, 1 fausse, 1 manquée', () => {
    const fr = read('eval/voix/phrases.fr.json');
    const out = read('eval/voix/exemples/extraction.fr.exemple.json');
    const s = summarize(scoreExtraction(fr.phrases, out.sorties));
    expect(s.counts).toMatchObject({ invented: 1, wrong: 1, missed: 1 });
    expect(s.foreign).toBe(0);
    expect(s.missingOutputs).toEqual([]);
  });
  it('des sorties parfaites sur le corpus actuel restent « inconcluantes » : il est trop petit pour certifier', () => {
    const fr = read('eval/voix/phrases.fr.json');
    const perfect = fr.phrases.map((p) => ({ id: p.id, extracted: p.expected }));
    const s = summarize(scoreExtraction(fr.phrases, perfect));
    expect(s.counts.correct).toBe(s.slots);
    expect(decide(s, read('eval/voix/criteres.json').gates).status).toBe('inconclusive');
  });
  it('le rapport dit ce qui est mesuré et ne conclut pas « bon » sans décision', () => {
    const fr = read('eval/voix/phrases.fr.json');
    const out = read('eval/voix/exemples/extraction.fr.exemple.json');
    const scored = scoreExtraction(fr.phrases, out.sorties);
    const summary = summarize(scored);
    const criteria = read('eval/voix/criteres.json');
    const md = renderReport(
      [
        {
          code: 'fr',
          label: 'Français',
          counted: true,
          summary,
          slots: scored.slots,
          decision: decide(summary, criteria.gates),
        },
      ],
      criteria,
    );
    expect(md).toContain('PROPOSITION à valider');
    expect(md).toContain('NON proposable');
    expect(md).toContain('| fr-04 | stools | ∅ | 3 | invented |');
  });
});
