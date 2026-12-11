// Lecture de l'écran d'un appareil (#136) : extraction, ambiguïtés, et jamais d'enregistrement sans confirmation.
import { buildScreenMeasurement, normalizeDigits, readScreen } from './screen-reader';

const at = new Date('2026-11-29T08:00:00Z');

describe('normalisation des chiffres à sept segments', () => {
  it("corrige les lettres prises pour des chiffres au contact d'un chiffre", () => {
    expect(normalizeDigits('1O2 mmHg')).toBe('102 mmHg');
    expect(normalizeDigits('SYS 12B')).toBe('SYS 128');
    expect(normalizeDigits('36,8 °C')).toBe('36.8 °C');
  });
  it('ne touche pas aux mots', () => {
    expect(normalizeDigits('SYS DIA PUL')).toBe('SYS DIA PUL');
  });
});

describe('tension artérielle', () => {
  it('lit « 120/80 »', () => {
    expect(readScreen('120/80 mmHg', 'blood_pressure')).toEqual({
      status: 'ok',
      kind: 'blood_pressure',
      values: [120, 80],
      unit: 'mmHg',
    });
  });
  it('lit les étiquettes SYS / DIA', () => {
    expect(readScreen('SYS mmHg 132\nDIA mmHg 85\nPUL/min 70', 'blood_pressure')).toMatchObject({
      status: 'ok',
      values: [132, 85],
    });
  });
  it("lit trois nombres empilés (systolique, diastolique, pouls) en ignorant l'heure", () => {
    expect(readScreen('08:15\n128\n82\n67', 'blood_pressure')).toMatchObject({
      status: 'ok',
      values: [128, 82],
    });
  });
  it('refuse une systolique inférieure à la diastolique', () => {
    expect(readScreen('80\n120', 'blood_pressure').status).toBe('ambiguous');
  });
  it('trop de nombres : ambigu, reprendre la photo', () => {
    expect(readScreen('128 82 67 99 110', 'blood_pressure').status).toBe('ambiguous');
  });
  it('aucun nombre : illisible', () => {
    expect(readScreen('Err', 'blood_pressure')).toEqual({ status: 'unreadable', kind: 'blood_pressure' });
  });
});

describe('mesures à une valeur', () => {
  it('glycémie en mg/dL par défaut, mmol/L si affiché', () => {
    expect(readScreen('104 mg/dL', 'blood_glucose')).toMatchObject({
      status: 'ok',
      values: [104],
      unit: 'mg/dL',
    });
    expect(readScreen('5.8 mmol/L', 'blood_glucose')).toMatchObject({
      status: 'ok',
      values: [5.8],
      unit: 'mmol/L',
    });
  });
  it("ignore la date et l'heure affichées", () => {
    expect(readScreen('29/11/2026 07:45\n98 mg/dL', 'blood_glucose')).toMatchObject({
      status: 'ok',
      values: [98],
    });
  });
  it('température en °C ou °F', () => {
    expect(readScreen('36,8 °C', 'body_temperature')).toMatchObject({ values: [36.8], unit: '°C' });
    expect(readScreen('98.4 °F', 'body_temperature')).toMatchObject({ values: [98.4], unit: '°F' });
  });
  it('saturation : une fréquence hors de la plage technique est écartée, une fréquence dans la plage rend la lecture ambiguë', () => {
    expect(readScreen('SpO2 97 %\nPR 112', 'oxygen_saturation')).toMatchObject({
      status: 'ok',
      values: [97],
      unit: '%',
    });
    expect(readScreen('SpO2 97 %\nPR 85', 'oxygen_saturation').status).toBe('ambiguous');
  });
  it('fréquence cardiaque', () => {
    expect(readScreen('♥ 72 bpm', 'heart_rate')).toMatchObject({ status: 'ok', values: [72] });
  });
  it('poids en kg ou lb', () => {
    expect(readScreen('68.4 kg', 'body_weight')).toMatchObject({ values: [68.4], unit: 'kg' });
    expect(readScreen('150.8 lb', 'body_weight')).toMatchObject({ values: [150.8], unit: 'lb' });
  });
  it('deux valeurs plausibles : ambigu, jamais de choix au hasard', () => {
    expect(readScreen('104 120', 'blood_glucose')).toEqual({
      status: 'ambiguous',
      kind: 'blood_glucose',
      candidates: [104, 120],
    });
  });
  it('valeur aberrante (chiffre manqué) : illisible', () => {
    expect(readScreen('9999', 'heart_rate').status).toBe('unreadable');
  });
});

describe('enregistrement', () => {
  it('construit la ligne seulement après confirmation', () => {
    expect(
      buildScreenMeasurement('blood_pressure', {
        confirmed: true,
        values: [120, 80],
        unit: 'mmHg',
        measuredAt: at,
      }),
    ).toEqual({
      kind: 'blood_pressure',
      value_1: 120,
      value_2: 80,
      unit: 'mmHg',
      measured_at: at.toISOString(),
      source: 'screen_scan',
    });
  });
  it('refuse sans confirmation explicite', () => {
    const notConfirmed = {
      confirmed: false,
      values: [98],
      unit: 'mg/dL',
      measuredAt: at,
    } as unknown as Parameters<typeof buildScreenMeasurement>[1];
    expect(() => buildScreenMeasurement('blood_glucose', notConfirmed)).toThrow(/confirmation/);
  });
  it('refuse des valeurs incomplètes ou une unité étrangère au type', () => {
    expect(() =>
      buildScreenMeasurement('blood_pressure', {
        confirmed: true,
        values: [120],
        unit: 'mmHg',
        measuredAt: at,
      }),
    ).toThrow();
    expect(() =>
      buildScreenMeasurement('heart_rate', { confirmed: true, values: [72], unit: 'mmHg', measuredAt: at }),
    ).toThrow();
  });
});
