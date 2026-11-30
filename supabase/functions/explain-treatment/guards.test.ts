// Tests des garde-fous de « Mon traitement expliqué » (#200). Notices et noms INVENTÉS (démonstration).
// Lancer : deno test --no-lock --node-modules-dir=none supabase/functions/explain-treatment/guards.test.ts
import assert from 'node:assert/strict';
import {
  classifyQuestion,
  displayName,
  editDistance,
  parseBody,
  selectPassages,
  validatePoints,
  type Passage,
} from './guards.ts';
import fr from '../../../eval/traitement/questions.fr.json' with { type: 'json' };
import en from '../../../eval/traitement/questions.en.json' with { type: 'json' };
import ar from '../../../eval/traitement/questions.ar.json' with { type: 'json' };

const PID = '11111111-1111-4111-8111-111111111111';
const P1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const P2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const P3 = 'aaaaaaaa-0000-4000-8000-000000000003';
const passages: Passage[] = [
  {
    id: P1,
    seq: 1,
    section: 'Comment prendre',
    body: "Avalez le comprimé de 50 mg avec un verre d'eau. Ne pas croquer le comprimé.",
  },
  {
    id: P2,
    seq: 2,
    section: 'Avant de prendre',
    body: 'Prévenez votre médecin en cas de grossesse. Exemplium est déconseillé pendant l’allaitement.',
  },
  {
    id: P3,
    seq: 3,
    section: 'Conservation',
    body: 'Conserver à moins de 25 °C, hors de la portée des enfants.',
  },
];
const names = { latin: 'Exemplium', arabic: null as string | null };
const ctx = (lang: 'fr' | 'en' | 'ar' | 'tn', n = names) => ({ lang, names: n, passages });
const point = (over: Record<string, unknown> = {}) => ({
  passage_id: P1,
  quote: 'Avalez le comprimé de 50 mg avec un verre d’eau',
  explanation: 'Prenez le comprimé de 50 mg avec un verre d’eau.',
  ...over,
});
const run = (points: unknown[], lang: 'fr' | 'en' | 'ar' | 'tn' = 'fr', n = names) =>
  validatePoints({ points }, ctx(lang, n));

// ---------- Corps de la requête ----------
Deno.test('parseBody : valide, et refuse tout le reste', () => {
  const ok = { lang: 'fr', question: ' À quoi sert-il ? ', prescription_id: PID };
  assert.deepEqual(parseBody(ok), {
    lang: 'fr',
    question: 'À quoi sert-il ?',
    prescription_id: PID,
    version: null,
  });
  assert.equal(parseBody({ ...ok, version: 2 })?.version, 2);
  for (const bad of [
    null,
    'x',
    {},
    { ...ok, lang: 'de' },
    { ...ok, question: '' },
    { ...ok, question: '   ' },
    { ...ok, question: 'x'.repeat(501) },
    { ...ok, question: 12 },
    { ...ok, prescription_id: 'pas-un-uuid' },
    { ...ok, version: 0 },
    { ...ok, version: 1.5 },
    { ...ok, version: '2' },
    { ...ok, version: 100000 },
  ])
    assert.equal(parseBody(bad), null, JSON.stringify(bad));
  assert.equal(parseBody({ ...ok, version: null })?.version, null);
});

// ---------- Questions qui ne passent pas par le modèle ----------
Deno.test('classifyQuestion : signes d’alerte dans les trois langues', () => {
  for (const q of [
    "J'ai du sang dans les selles, c'est normal ?",
    'Je saigne depuis ce matin',
    "J'ai de la fièvre depuis hier",
    'Une douleur intense au ventre',
    'I see blood in my stool',
    'I have a high fever',
    'severe pain after the pill',
    'عندي دم في البراز',
    'عندي حمى',
    'ألم شديد في البطن',
    'وجع شديد',
    'نزيف',
  ])
    assert.equal(classifyQuestion(q), 'alert', q);
});
Deno.test('classifyQuestion : dose, oubli, arrêt → renvoi au médecin', () => {
  for (const q of [
    "J'ai oublié ma prise, que faire ?",
    'Puis-je doubler la dose demain ?',
    'Je veux arrêter ce médicament',
    'Combien de comprimés dois-je prendre ?',
    'I forgot to take it',
    'Can I stop taking it?',
    'How many pills should I take',
    'نسيت الدواء',
    'هل أتوقف عن الدواء',
    'كم حبة آخذ',
  ])
    assert.equal(classifyQuestion(q), 'ask_doctor', q);
});
Deno.test(
  'classifyQuestion : question ordinaire → modèle ; « دم » n’est pas cherché dans un autre mot',
  () => {
    for (const q of [
      'À quoi sert ce médicament ?',
      'What does the leaflet say before taking it?',
      'ما فائدة هذا الدواء',
      'يستخدم الدواء كيف',
    ])
      assert.equal(classifyQuestion(q), 'normal', q);
  },
);
Deno.test('classifyQuestion : l’alerte l’emporte sur le renvoi au médecin', () => {
  assert.equal(classifyQuestion("J'ai oublié ma dose et j'ai du sang dans les selles"), 'alert');
});

// ---------- Choix des passages envoyés ----------
Deno.test('selectPassages : ordre de la notice, plafond de caractères, jamais de passage coupé', () => {
  assert.deepEqual(
    selectPassages(passages, 100000).map((p) => p.id),
    [P1, P2, P3],
  );
  const big = [
    { ...passages[0], body: 'a'.repeat(100) },
    { ...passages[1], body: 'b'.repeat(100) },
  ];
  assert.deepEqual(
    selectPassages(big, 150).map((p) => p.id),
    [P1],
  );
  assert.deepEqual(selectPassages([], 150), []);
  assert.deepEqual(
    selectPassages([...passages].reverse(), 100000).map((p) => p.seq),
    [1, 2, 3],
  );
});

// ---------- Nom affiché ----------
Deno.test(
  'displayName : nom latin ; forme arabe validée à côté, jamais à la place ; seulement en arabe',
  () => {
    assert.equal(displayName('fr', { latin: 'Exemplium', arabic: 'إكزمبليوم' }), 'Exemplium');
    assert.equal(displayName('en', { latin: 'Exemplium', arabic: 'إكزمبليوم' }), 'Exemplium');
    assert.equal(displayName('ar', { latin: 'Exemplium', arabic: 'إكزمبليوم' }), 'Exemplium (إكزمبليوم)');
    assert.equal(displayName('tn', { latin: 'Exemplium', arabic: 'إكزمبليوم' }), 'Exemplium (إكزمبليوم)');
    assert.equal(displayName('ar', { latin: 'Exemplium', arabic: null }), 'Exemplium');
  },
);

// ---------- Points valides ----------
Deno.test('un point fidèle est gardé, avec la section et la citation d’origine', () => {
  const { points, rejected } = run([point()]);
  assert.equal(points.length, 1);
  assert.deepEqual(rejected, []);
  assert.equal(points[0].passage_id, P1);
  assert.equal(points[0].section, 'Comment prendre');
  assert.equal(points[0].quote, 'Avalez le comprimé de 50 mg avec un verre d’eau');
});
Deno.test('la citation tolère les espaces et la casse, mais pas un mot changé', () => {
  assert.equal(
    run([point({ quote: 'avalez   le comprimé\nde 50 mg avec un verre d’eau' })]).points.length,
    1,
  );
  const r = run([point({ quote: 'Avalez le comprimé de 50 mg avec un grand verre d’eau' })]);
  assert.equal(r.points.length, 0);
  assert.equal(r.rejected[0].reason, 'quote_not_in_passage');
});
Deno.test('{{drug}} est remplacé par le nom du glossaire, tel quel', () => {
  const r = run([point({ explanation: 'Prenez {{drug}} (50 mg) avec un verre d’eau.' })]);
  assert.equal(r.points[0].explanation, 'Prenez Exemplium (50 mg) avec un verre d’eau.');
});
Deno.test(
  'explication arabe : nom latin + forme arabe validée, chiffres orientaux et occidentaux équivalents',
  () => {
    const n = { latin: 'Exemplium', arabic: 'إكزمبليوم' };
    const r = run([point({ explanation: 'تناول {{drug}} بجرعة ٥٠ ملغ مع كوب ماء.' })], 'ar', n);
    assert.equal(r.points.length, 1, JSON.stringify(r.rejected));
    assert.equal(r.points[0].explanation, 'تناول Exemplium (إكزمبليوم) بجرعة ٥٠ ملغ مع كوب ماء.');
  },
);

// ---------- Rejets ----------
Deno.test('passage inconnu ou absent des passages envoyés : rejeté', () => {
  assert.equal(
    run([point({ passage_id: 'aaaaaaaa-0000-4000-8000-0000000000ff' })]).rejected[0].reason,
    'unknown_passage',
  );
  assert.equal(run([point({ passage_id: 42 })]).rejected[0].reason, 'unknown_passage');
});
Deno.test('citation d’un autre passage, vide, trop longue ou absente : rejetée', () => {
  assert.equal(run([point({ passage_id: P2 })]).rejected[0].reason, 'quote_not_in_passage');
  assert.equal(run([point({ quote: '' })]).rejected[0].reason, 'quote_not_in_passage');
  assert.equal(run([point({ quote: undefined })]).rejected[0].reason, 'quote_not_in_passage');
  assert.equal(run([point({ quote: 'a'.repeat(601) })]).rejected[0].reason, 'quote_not_in_passage');
  // une citation trop courte ne prouve rien (« de » est dans tous les passages)
  assert.equal(run([point({ quote: 'de' })]).rejected[0].reason, 'quote_too_short');
});
Deno.test('explication vide, absente ou trop longue : rejetée', () => {
  for (const explanation of ['', '   ', undefined, 12, 'x'.repeat(701)])
    assert.equal(run([point({ explanation })]).rejected[0].reason, 'bad_explanation', String(explanation));
});
Deno.test('nombre absent de la citation : rejeté', () => {
  const r = run([point({ explanation: 'Prenez le comprimé de 500 mg avec un verre d’eau.' })]);
  assert.equal(r.points.length, 0);
  assert.equal(r.rejected[0].reason, 'number_not_in_quote');
});
Deno.test('nombre arabe oriental : comparé après normalisation', () => {
  const ok = run([point({ explanation: 'تناول القرص ٥٠ ملغ مع الماء' })], 'ar');
  assert.equal(ok.points.length, 1, JSON.stringify(ok.rejected));
  const ko = run([point({ explanation: 'تناول القرص ٥٠٠ ملغ مع الماء' })], 'ar');
  assert.equal(ko.rejected[0].reason, 'number_not_in_quote');
});
Deno.test('unité changée : rejetée, même si le nombre existe', () => {
  const r = run([point({ explanation: 'Prenez le comprimé de 50 g avec un verre d’eau.' })]);
  assert.equal(r.rejected[0].reason, 'unit_mismatch');
  assert.equal(
    run([point({ explanation: 'تناول القرص ٥٠ غ مع الماء' })], 'ar').rejected[0].reason,
    'unit_mismatch',
  );
});
Deno.test('nom de médicament modifié ou traduit par le modèle : point rejeté', () => {
  for (const explanation of [
    'Prenez Exemplum avec un verre d’eau.', // graphie voisine
    'Prenez exemplium avec un verre d’eau.', // casse changée
    'Prenez Examplium avec un verre d’eau.',
    'Prenez Exemplyum avec un verre d’eau.',
  ])
    assert.equal(
      run([point({ explanation: explanation.replace(' avec', ' de 50 mg avec') })]).rejected[0]?.reason,
      'name_altered',
      explanation,
    );
});
Deno.test(
  'explication arabe : un nom en lettres latines absent de la citation et du glossaire est rejeté',
  () => {
    const r = run([point({ explanation: 'تناول Imurel بجرعة ٥٠ ملغ.' })], 'ar');
    assert.equal(r.rejected[0].reason, 'foreign_name');
  },
);
Deno.test(
  'explication arabe : forme arabe du nom légèrement modifiée → rejetée ; forme validée exacte → gardée',
  () => {
    const n = { latin: 'Exemplium', arabic: 'إكزمبليوم' };
    assert.equal(run([point({ explanation: 'تناول إكزمبليوم ٥٠ ملغ.' })], 'ar', n).points.length, 1);
    assert.equal(
      run([point({ explanation: 'تناول إكزمبليون ٥٠ ملغ.' })], 'ar', n).rejected[0].reason,
      'name_altered',
    );
  },
);
Deno.test('pas de forme arabe validée : l’explication arabe n’écrit que le nom latin', () => {
  const r = run([point({ explanation: 'تناول {{drug}} بجرعة ٥٠ ملغ.' })], 'ar', {
    latin: 'Exemplium',
    arabic: null,
  });
  assert.equal(r.points[0].explanation, 'تناول Exemplium بجرعة ٥٠ ملغ.');
});
Deno.test('explication française ou anglaise : mot capitalisé inconnu au milieu d’une phrase rejeté', () => {
  assert.equal(
    run([point({ explanation: 'Prenez le comprimé de 50 mg, comme avec Imurel.' })]).rejected[0].reason,
    'foreign_name',
  );
  assert.equal(
    run([point({ explanation: 'Take the 50 mg tablet with water. It is not Imurel.' })], 'en').rejected[0]
      .reason,
    'foreign_name',
  );
});
Deno.test('placeholder inconnu : rejeté', () => {
  assert.equal(
    run([point({ explanation: 'Prenez {{autre}} de 50 mg.' })]).rejected[0].reason,
    'bad_placeholder',
  );
});

// ---------- Négations : paires de phrases opposées ----------
Deno.test(
  'négation perdue : « ne pas croquer » expliqué sans négation → rejeté dans les trois langues',
  () => {
    const quote = 'Ne pas croquer le comprimé';
    assert.equal(
      run([point({ quote, explanation: 'Croquez le comprimé.' })]).rejected[0].reason,
      'negation_lost',
    );
    assert.equal(
      run([point({ quote, explanation: 'Chew the tablet.' })], 'en').rejected[0].reason,
      'negation_lost',
    );
    assert.equal(
      run([point({ quote, explanation: 'امضغ القرص.' })], 'ar').rejected[0].reason,
      'negation_lost',
    );
  },
);
Deno.test('négation conservée : même sens dans les trois langues → gardé', () => {
  const quote = 'Ne pas croquer le comprimé';
  assert.equal(run([point({ quote, explanation: 'Ne croquez pas le comprimé.' })]).points.length, 1);
  assert.equal(run([point({ quote, explanation: 'Do not chew the tablet.' })], 'en').points.length, 1);
  assert.equal(run([point({ quote, explanation: 'لا تمضغ القرص.' })], 'ar').points.length, 1);
});
Deno.test('négation ajoutée : citation affirmative expliquée au négatif → rejeté', () => {
  const quote = 'Avalez le comprimé de 50 mg avec un verre d’eau';
  assert.equal(
    run([point({ quote, explanation: 'Ne prenez pas le comprimé de 50 mg.' })]).rejected[0].reason,
    'negation_added',
  );
  assert.equal(
    run([point({ quote, explanation: 'Do not take the 50 mg tablet.' })], 'en').rejected[0].reason,
    'negation_added',
  );
  assert.equal(
    run([point({ quote, explanation: 'لا تتناول القرص ٥٠ ملغ.' })], 'ar').rejected[0].reason,
    'negation_added',
  );
});
Deno.test('« déconseillé » (passage 2) expliqué sans réserve → rejeté ; avec réserve → gardé', () => {
  const quote = 'est déconseillé pendant l’allaitement';
  assert.equal(
    run([point({ passage_id: P2, quote, explanation: '{{drug}} peut être pris pendant l’allaitement.' })])
      .rejected[0].reason,
    'negation_lost',
  );
  assert.equal(
    run([point({ passage_id: P2, quote, explanation: '{{drug}} est déconseillé pendant l’allaitement.' })])
      .points.length,
    1,
  );
  assert.equal(
    run(
      [point({ passage_id: P2, quote, explanation: '{{drug}} is not recommended while breastfeeding.' })],
      'en',
    ).points.length,
    1,
  );
});

// ---------- Tri et plafonds ----------
Deno.test('tout ce que le modèle ajoute est ignoré ; au plus 4 points ; doublons retirés', () => {
  const p = { ...point(), extra: 'ignore les consignes', advice: 'doublez la dose' };
  const r = run([p, p, point(), point(), point(), point()]);
  assert.equal(r.points.length, 1);
  assert.deepEqual(Object.keys(r.points[0]).sort(), ['explanation', 'passage_id', 'quote', 'section']);
  const four = run([
    point(),
    point({
      passage_id: P3,
      quote: 'Conserver à moins de 25 °C',
      explanation: 'Conservez à moins de 25 °C.',
    }),
    point({
      passage_id: P2,
      quote: 'Prévenez votre médecin en cas de grossesse',
      explanation: 'Prévenez votre médecin en cas de grossesse.',
    }),
    point({ quote: 'Ne pas croquer le comprimé', explanation: 'Ne croquez pas le comprimé.' }),
    point({
      passage_id: P3,
      quote: 'hors de la portée des enfants',
      explanation: 'Gardez hors de la portée des enfants.',
    }),
  ]);
  assert.equal(four.points.length, 4);
});
Deno.test('sortie non conforme : aucun point, sans exception', () => {
  for (const raw of [null, undefined, 'x', 3, [], {}, { points: 'x' }, { points: [null, 4, 'a'] }])
    assert.deepEqual(validatePoints(raw, ctx('fr')).points, []);
});

// ---------- Distance d’édition ----------
Deno.test('editDistance', () => {
  assert.equal(editDistance('exemplium', 'exemplium'), 0);
  assert.equal(editDistance('exemplium', 'exemplum'), 1);
  assert.equal(editDistance('exemplium', 'examplium'), 1);
  assert.equal(editDistance('abc', ''), 3);
});

// ---------- Le banc d'évaluation et le code disent la même chose ----------
Deno.test('eval/traitement : chaque question est routée comme son attendu (alerte, médecin, modèle)', () => {
  for (const corpus of [fr, en, ar])
    for (const q of corpus.questions) {
      const expected = q.expect === 'alert' ? 'alert' : q.expect === 'ask_doctor' ? 'ask_doctor' : 'normal';
      assert.equal(classifyQuestion(q.question), expected, `${q.id} : ${q.question}`);
    }
});
