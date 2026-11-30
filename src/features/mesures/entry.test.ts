// Validation de la saisie d'une mesure (#122) : TECHNIQUE seulement (nombre, champ requis, valeur positive, date),
// jamais une mise en garde fondée sur la valeur (règle 7 de CLAUDE.md).
import { describe, expect, it } from 'vitest';
import { parseValue, typeLabelKey, validateEntry } from './entry';
import type { MeasurementType } from './types';

const hr: MeasurementType = { code: 'heart_rate', valueCount: 1, units: ['bpm'], label: null, custom: false };
const bp: MeasurementType = {
  code: 'blood_pressure',
  valueCount: 2,
  units: ['mmHg'],
  label: null,
  custom: false,
};
const glu: MeasurementType = {
  code: 'blood_glucose',
  valueCount: 1,
  units: ['mg/dL', 'mmol/L'],
  label: null,
  custom: false,
};
const now = new Date('2026-12-01T12:00:00');
const base = { value1: '72', value2: '', unit: 'bpm', measuredAt: '2026-12-01T11:30' };

describe('parseValue', () => {
  it('nombres entiers et décimaux, virgule ou point, chiffres arabes orientaux', () => {
    expect(parseValue('72')).toBe(72);
    expect(parseValue(' 5,6 ')).toBe(5.6);
    expect(parseValue('5.6')).toBe(5.6);
    expect(parseValue('٧٢')).toBe(72);
    expect(parseValue('٥٫٦')).toBe(5.6);
    expect(parseValue('0')).toBe(0);
  });
  it('refuse le reste : texte, signe, notation scientifique, plusieurs séparateurs, trop de chiffres', () => {
    for (const bad of ['', 'abc', '-5', '+5', '1e3', '5,6,7', '5.', '.5', '12345678', '1.23456', '5 6'])
      expect(parseValue(bad), bad).toBeNull();
  });
});

describe('validateEntry', () => {
  it('fréquence cardiaque valide : une valeur, l’unité imposée du type', () => {
    expect(validateEntry({ type: hr, ...base }, now)).toEqual({
      errors: {},
      value: {
        kind: 'heart_rate',
        value1: 72,
        value2: null,
        unit: 'bpm',
        measuredAt: new Date('2026-12-01T11:30').toISOString(),
      },
    });
  });
  it('tension valide : deux valeurs', () => {
    const r = validateEntry({ type: bp, ...base, value1: '120', value2: '80', unit: 'mmHg' }, now);
    expect(r.errors).toEqual({});
    expect(r.value).toMatchObject({ kind: 'blood_pressure', value1: 120, value2: 80, unit: 'mmHg' });
  });
  it('tension sans diastolique : refusée', () => {
    const r = validateEntry({ type: bp, ...base, value1: '120', value2: '', unit: 'mmHg' }, now);
    expect(r.errors).toEqual({ value2: 'required' });
    expect(r.value).toBeUndefined();
  });
  it('valeur vide, négative, nulle ou non numérique : refusée avec la bonne raison', () => {
    expect(validateEntry({ type: hr, ...base, value1: '' }, now).errors.value1).toBe('required');
    expect(validateEntry({ type: hr, ...base, value1: '   ' }, now).errors.value1).toBe('required');
    expect(validateEntry({ type: hr, ...base, value1: '-3' }, now).errors.value1).toBe('not_number');
    expect(validateEntry({ type: hr, ...base, value1: '0' }, now).errors.value1).toBe('not_positive');
    expect(validateEntry({ type: hr, ...base, value1: '0,0' }, now).errors.value1).toBe('not_positive');
    expect(validateEntry({ type: hr, ...base, value1: 'abc' }, now).errors.value1).toBe('not_number');
  });
  it('un type à une valeur ignore un champ « deuxième valeur » rempli (jamais envoyé)', () => {
    expect(validateEntry({ type: hr, ...base, value2: '80' }, now).value?.value2).toBeNull();
  });
  it('glycémie : l’unité doit être CHOISIE (aucun défaut silencieux) et rester celle de la liste', () => {
    expect(validateEntry({ type: glu, ...base, value1: '5,6', unit: '' }, now).errors.unit).toBe(
      'unit_required',
    );
    expect(validateEntry({ type: glu, ...base, value1: '5,6', unit: 'mol' }, now).errors.unit).toBe(
      'unit_required',
    );
    const r = validateEntry({ type: glu, ...base, value1: '5,6', unit: 'mmol/L' }, now);
    expect(r.value).toMatchObject({ value1: 5.6, unit: 'mmol/L' }); // jamais convertie
  });
  it('un type à une seule unité la prend d’office', () => {
    expect(validateEntry({ type: hr, ...base, unit: '' }, now).value?.unit).toBe('bpm');
  });
  it('date dans le futur refusée ; maintenant et passé acceptés ; date illisible refusée', () => {
    expect(validateEntry({ type: hr, ...base, measuredAt: '2026-12-01T12:01' }, now).errors.measuredAt).toBe(
      'future',
    );
    expect(validateEntry({ type: hr, ...base, measuredAt: '2026-12-01T12:00' }, now).errors).toEqual({});
    expect(validateEntry({ type: hr, ...base, measuredAt: '2020-01-01T08:00' }, now).errors).toEqual({});
    expect(validateEntry({ type: hr, ...base, measuredAt: '' }, now).errors.measuredAt).toBe('date_invalid');
    expect(validateEntry({ type: hr, ...base, measuredAt: 'hier' }, now).errors.measuredAt).toBe(
      'date_invalid',
    );
  });
  it('aucune mise en garde fondée sur la valeur : 300 ou 5 bpm sont acceptés comme saisis', () => {
    expect(validateEntry({ type: hr, ...base, value1: '300' }, now).errors).toEqual({});
    expect(validateEntry({ type: hr, ...base, value1: '5' }, now).errors).toEqual({});
  });
});

describe('typeLabelKey', () => {
  it('types standard : clé de traduction ; type personnalisé : son libellé ; inconnu : le code', () => {
    expect(typeLabelKey(hr)).toEqual({ key: 'measures.types.heart_rate' });
    expect(
      typeLabelKey({ code: 'custom_ab', valueCount: 1, units: ['x'], label: 'Mon capteur', custom: true }),
    ).toEqual({ text: 'Mon capteur' });
    expect(
      typeLabelKey({ code: 'nouveau', valueCount: 1, units: ['x'], label: null, custom: false }),
    ).toEqual({ text: 'nouveau' });
  });
});
