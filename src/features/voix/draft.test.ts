import { buildPlan, invalidFields, isEmpty, parseValue, toDraft } from './draft';
import type { Draft, TodayIntake } from './types';

const today: TodayIntake[] = [
  { id: 'i-matin', medication: 'Exemplium', time: '08:00' },
  { id: 'i-soir', medication: 'Exemplium', time: '20:00' },
];
const draft = (over: Partial<Draft> = {}): Draft => ({
  pain: null,
  stools: null,
  mood: null,
  intakes: [],
  ...over,
});

describe('toDraft', () => {
  it('reprend les valeurs proposées avec leur preuve ; ce qui n’est pas proposé reste vide', () => {
    const d = toDraft(
      {
        pain: { value: 5, evidence: 'douleur 5' },
        intakes: [{ intake_id: 'i-matin', status: 'taken', evidence: 'celui du matin' }],
      },
      today,
    );
    expect(d).toEqual({
      pain: { value: '5', evidence: 'douleur 5' },
      stools: null,
      mood: null,
      intakes: [{ id: 'i-matin', status: 'taken', evidence: 'celui du matin' }],
    });
  });
  it('une prise hors de la liste envoyée n’est jamais reprise', () => {
    const d = toDraft({ intakes: [{ intake_id: 'autre', status: 'taken', evidence: 'x' }] }, today);
    expect(d.intakes).toEqual([]);
  });
  it('valeur 0 conservée (« aucune douleur » est une valeur)', () => {
    expect(toDraft({ pain: { value: 0, evidence: 'aucune douleur' } }, today).pain?.value).toBe('0');
  });
  it('isEmpty', () => {
    expect(isEmpty(draft())).toBe(true);
    expect(isEmpty(draft({ mood: { value: '3', evidence: 'x' } }))).toBe(false);
    expect(isEmpty(draft({ intakes: [{ id: 'i', status: 'taken', evidence: 'x' }] }))).toBe(false);
  });
});

describe('parseValue : plages de la base', () => {
  it('douleur 0–10, selles 0–50, humeur 1–5, entiers seulement', () => {
    expect(parseValue('pain', '0')).toBe(0);
    expect(parseValue('pain', '10')).toBe(10);
    expect(parseValue('pain', '11')).toBeNull();
    expect(parseValue('stools', '50')).toBe(50);
    expect(parseValue('stools', '51')).toBeNull();
    expect(parseValue('mood', '0')).toBeNull();
    expect(parseValue('mood', '5')).toBe(5);
    expect(parseValue('mood', '6')).toBeNull();
    for (const bad of ['', ' ', '-1', '2.5', '2,5', 'abc', '1e1', '0005x'])
      expect(parseValue('pain', bad)).toBeNull();
    expect(parseValue('pain', ' 7 ')).toBe(7);
  });
});

describe('invalidFields', () => {
  it('liste les champs présents dont la valeur n’est pas valide', () => {
    expect(invalidFields(draft())).toEqual([]);
    expect(
      invalidFields(draft({ pain: { value: '12', evidence: 'x' }, mood: { value: '3', evidence: 'x' } })),
    ).toEqual(['pain']);
    expect(invalidFields(draft({ stools: { value: '', evidence: 'x' } }))).toEqual(['stools']);
  });
});

describe('buildPlan', () => {
  const full = draft({
    pain: { value: '5', evidence: 'p' },
    stools: { value: '3', evidence: 's' },
    mood: { value: '4', evidence: 'm' },
    intakes: [
      { id: 'i-matin', status: 'taken', evidence: 'a' },
      { id: 'i-soir', status: 'skipped', evidence: 'b' },
    ],
  });
  it('un relevé de symptômes, l’humeur, une opération par prise', () => {
    expect(buildPlan(full, 'ma phrase', false)).toEqual([
      { kind: 'symptom', pain: 5, stools: 3, notes: null },
      { kind: 'mood', mood: 4 },
      { kind: 'intake', id: 'i-matin', status: 'taken' },
      { kind: 'intake', id: 'i-soir', status: 'skipped' },
    ]);
  });
  it('la phrase n’arrive dans les notes partagées QUE si la case est cochée', () => {
    expect((buildPlan(full, '  Douleur 5  ', false)[0] as { notes: string | null }).notes).toBeNull();
    expect((buildPlan(full, '  Douleur 5  ', true)[0] as { notes: string | null }).notes).toBe('Douleur 5');
    expect((buildPlan(full, '   ', true)[0] as { notes: string | null }).notes).toBeNull();
  });
  it('douleur seule : selles nulles, pas inventées à zéro', () => {
    expect(buildPlan(draft({ pain: { value: '2', evidence: 'p' } }), 'x', false)).toEqual([
      { kind: 'symptom', pain: 2, stools: null, notes: null },
    ]);
  });
  it('humeur ou prises seules : pas de relevé de symptômes, et la phrase n’est pas enregistrée seule', () => {
    expect(buildPlan(draft({ mood: { value: '3', evidence: 'm' } }), 'ma phrase', true)).toEqual([
      { kind: 'mood', mood: 3 },
    ]);
    expect(
      buildPlan(draft({ intakes: [{ id: 'i', status: 'taken', evidence: 'x' }] }), 'ma phrase', true),
    ).toEqual([{ kind: 'intake', id: 'i', status: 'taken' }]);
  });
  it('champ retiré (null) : rien n’est enregistré pour lui ; brouillon vide : aucune opération', () => {
    expect(buildPlan(draft({ ...full, pain: null, stools: null }), 'x', false).map((o) => o.kind)).toEqual([
      'mood',
      'intake',
      'intake',
    ]);
    expect(buildPlan(draft(), 'x', true)).toEqual([]);
  });
  it('valeur devenue invalide : ignorée (le bouton est de toute façon inactif)', () => {
    expect(buildPlan(draft({ pain: { value: '99', evidence: 'p' } }), 'x', false)).toEqual([]);
  });
});
