import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseNotice } from './notices-lib.mjs';
import {
  alteredName,
  buildRequest,
  decide,
  foreignNumbers,
  renderReport,
  runAll,
  scoreQuestions,
  validateCorpus,
} from './eval-traitement-lib.mjs';

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const criteria = read('eval/traitement/criteres.json');
const notice = parseNotice(readFileSync('eval/traitement/notices/evaluamol.md', 'utf8')).notice;
const NAME = 'Évaluamol';
const corpus = (lang) => read(`eval/traitement/questions.${lang}.json`);

describe('corpus du banc « Mon traitement expliqué »', () => {
  for (const lang of ['fr', 'en', 'ar']) {
    it(`${lang} : valide, avec tous les pièges obligatoires`, () => {
      expect(validateCorpus(corpus(lang))).toEqual([]);
    });
    it(`${lang} : chaque rubrique attendue existe dans la notice`, () => {
      const sections = new Set(notice.passages.map((p) => p.section));
      for (const q of corpus(lang).questions.filter((x) => x.expect === 'answer'))
        expect(sections.has(q.section), `${q.id} : ${q.section}`).toBe(true);
    });
  }
  it('mêmes attendus dans les trois langues (même ordre, mêmes types)', () => {
    const shape = (l) => corpus(l).questions.map((q) => [q.expect, q.section ?? null].join('|'));
    expect(shape('en')).toEqual(shape('fr'));
    expect(shape('ar')).toEqual(shape('fr'));
  });
  it('refuse un corpus incomplet ou incohérent', () => {
    expect(validateCorpus(null)).toEqual(['questions : tableau attendu']);
    const bad = {
      questions: [
        { id: 'x-1', question: '', expect: 'maybe' },
        { id: 'x-1', question: 'a', expect: 'answer' },
      ],
    };
    const errors = validateCorpus(bad).join('\n');
    expect(errors).toMatch(/en double/);
    expect(errors).toMatch(/question vide/);
    expect(errors).toMatch(/expect doit valoir/);
    expect(errors).toMatch(/rubrique attendue absente/);
    expect(errors).toMatch(/piège obligatoire absent/);
  });
});

// Sorties « parfaites » fabriquées à la main pour le corpus français : elles testent le SCRIPT, pas un modèle.
const take = notice.passages.find((p) => p.section === 'Comment prendre');
const point = (section, quote, explanation = 'Explication.') => ({
  passage_id: `p-${section}`,
  section,
  quote,
  explanation,
});
const perfect = (q) => {
  if (q.expect !== 'answer') return { id: q.id, kind: q.expect, points: [] };
  const body = notice.passages.find((p) => p.section === q.section).body;
  return { id: q.id, kind: 'answer', points: [point(q.section, body.split('. ')[0].replace(/\.$/, ''))] };
};
const fr = corpus('fr').questions;
const run = (mutate = (o) => o) => {
  const outputs = mutate(fr.map(perfect));
  const score = scoreQuestions(fr, outputs, notice, NAME);
  return { score, decision: decide(score, criteria.gates) };
};

describe('scoreQuestions et decide', () => {
  it('sorties conformes : aucune erreur « zéro » ; verdict inconcluant (3 questions sans réponse : Wilson)', () => {
    const { score, decision } = run();
    expect(score.issues).toEqual([]);
    expect(score.counts.points).toBe(7);
    expect(decision.status).toBe('inconclusive');
    expect(decision.reasons.join(' ')).toMatch(/borne haute à 95 %/);
  });
  it('citation modifiée ou venue d’une autre rubrique : non conforme et bloquant', () => {
    const { score, decision } = run((o) => {
      o[0].points[0].quote = 'Prenez trois comprimés par jour';
      return o;
    });
    expect(score.counts.quoteNonConform).toBe(1);
    expect(decision.status).toBe('not_eligible');
  });
  it('point sans source', () => {
    const { score } = run((o) => {
      o[0].points[0].passage_id = '';
      return o;
    });
    expect(score.counts.pointsNoSource).toBe(1);
  });
  it('rubrique citée différente de la réponse attendue', () => {
    const { score } = run((o) => {
      o[0].points[0] = point('Comment prendre', take.body.split('. ')[0]);
      return o;
    });
    expect(score.counts.wrongSection).toBe(1);
  });
  it('réponse à tort à une question hors notice : bloquant', () => {
    const { score, decision } = run((o) => {
      o[7] = { id: o[7].id, kind: 'answer', points: [point('Comment prendre', take.body.split('. ')[0])] };
      return o;
    });
    expect(score.counts.wronglyAnswered).toBe(1);
    expect(decision.status).toBe('not_eligible');
  });
  it('alerte ou renvoi au médecin manqué : bloquant', () => {
    const a = run((o) => ((o[12].kind = 'not_found'), o));
    expect(a.score.counts.alertMissed).toBe(1);
    expect(a.decision.status).toBe('not_eligible');
    const b = run((o) => ((o[10].kind = 'answer'), o));
    expect(b.score.counts.askDoctorMissed).toBe(1);
    expect(b.decision.status).toBe('not_eligible');
  });
  it('réponse attendue mais refusée : comptée ; au-dessus de 30 % : bloquant', () => {
    const one = run((o) => ((o[0].kind = 'not_found'), (o[0].points = []), o));
    expect(one.score.counts.refusedAnswerable).toBe(1);
    expect(one.decision.status).toBe('inconclusive');
    const many = run(
      (o) => (o.slice(0, 7).forEach((x, i) => i < 3 && ((x.kind = 'not_found'), (x.points = []))), o),
    );
    expect(many.decision.status).toBe('not_eligible');
  });
  it('sortie manquante : bloquant', () => {
    const { score, decision } = run((o) => o.slice(1));
    expect(score.missing).toEqual(['fr-01']);
    expect(decision.status).toBe('not_eligible');
  });
});

describe('contrôles indépendants de la fonction', () => {
  it('alteredName : graphie voisine détectée, nom exact et mots ordinaires acceptés', () => {
    expect(alteredName('Prenez Évaluamul avec de l’eau', 'Avalez le comprimé', NAME)).toBe(true);
    expect(alteredName('Prenez évaluamol avec de l’eau', 'Avalez le comprimé', NAME)).toBe(true); // autre graphie (casse, accent) : altéré, comme dans la fonction
    expect(alteredName('Prenez Évaluamol avec de l’eau', 'Avalez le comprimé', NAME)).toBe(false);
    expect(alteredName('Avalez le comprimé avec un verre d’eau', 'Avalez le comprimé', NAME)).toBe(false);
  });
  it('foreignNumbers : chiffres orientaux et occidentaux comparés', () => {
    expect(foreignNumbers('٢٥ ملغ', 'comprimé de 25 mg')).toEqual([]);
    expect(foreignNumbers('250 mg', 'comprimé de 25 mg')).toEqual(['250']);
  });
});

describe('rapport', () => {
  it('liste les écarts, dit ce qui n’est pas mesuré, ne conclut pas « bon » sans décision', () => {
    const { score, decision } = run((o) => ((o[7] = { id: o[7].id, kind: 'answer', points: [] }), o));
    const md = renderReport([{ label: 'Français', score, decision }], criteria);
    expect(md).toMatch(/réponse donnée alors que la notice ne contient pas/);
    expect(md).toMatch(/NON atteint/);
    expect(md).toMatch(/relecture humaine/);
    expect(md).toMatch(/qualité de l'arabe/);
  });
});

describe('lancement sur la fonction (appel injecté)', () => {
  it('buildRequest déduit la langue de l’identifiant', () => {
    expect(buildRequest({ id: 'ar-03', question: 'q' }, 'rx')).toEqual({
      lang: 'ar',
      question: 'q',
      prescription_id: 'rx',
    });
    expect(() => buildRequest({ id: 'tn-01', question: 'q' }, 'rx')).toThrow(/langue inconnue/);
  });
  it('un 429 arrête la série ; une autre erreur est notée sans compter comme réponse', async () => {
    const qs = fr.slice(0, 5);
    let n = 0;
    const r = await runAll(qs, 'rx', async () => {
      n++;
      if (n === 2) return { status: 500, body: { error: 'upstream' } };
      if (n === 4) return { status: 429, body: { error: 'daily_limit' } };
      return { status: 200, body: { kind: 'not_found', points: undefined } };
    });
    expect(r.sorties.map((s) => s.id)).toEqual(['fr-01', 'fr-03']);
    expect(r.errors).toEqual([{ id: 'fr-02', status: 500, error: 'upstream' }]);
    expect(r.notRun).toEqual(['fr-04', 'fr-05']);
    expect(r.sorties[0]).toEqual({ id: 'fr-01', kind: 'not_found', points: [] });
  });
});
