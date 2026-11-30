// Assistant « Ajouter un appareil » (#135) : quels moyens proposer, et lesquels existent VRAIMENT aujourd'hui.
import { describe, expect, it } from 'vitest';
import { validateCustomType, validateDeviceName, waysFor } from './wizard';

describe('waysFor : moyens proposés selon la plateforme', () => {
  it('application native : les cinq moyens, dans l’ordre du parcours', () => {
    expect(waysFor(true).map((w) => w.way)).toEqual(['bluetooth', 'screen', 'file', 'qr', 'manual']);
  });
  it('version web : ni Bluetooth ni photo de l’écran (ils demandent l’application)', () => {
    expect(waysFor(false).map((w) => w.way)).toEqual(['file', 'qr', 'manual']);
  });
  it('seuls le code QR et la saisie à la main existent aujourd’hui ; les autres sont « bientôt » (aucune connexion simulée)', () => {
    const available = Object.fromEntries(waysFor(true).map((w) => [w.way, w.available]));
    expect(available).toEqual({ bluetooth: false, screen: false, file: false, qr: true, manual: true });
  });
  it('la même vérité sur le web pour les moyens communs', () => {
    expect(waysFor(false).find((w) => w.way === 'qr')?.available).toBe(true);
    expect(waysFor(false).find((w) => w.way === 'manual')?.available).toBe(true);
    expect(waysFor(false).find((w) => w.way === 'file')?.available).toBe(false);
  });
});

describe('validateDeviceName', () => {
  it('nom requis, 80 caractères au plus, espaces autour retirés', () => {
    expect(validateDeviceName('  Tensiomètre du salon ')).toEqual({ value: 'Tensiomètre du salon' });
    expect(validateDeviceName('   ')).toEqual({ error: 'name_required' });
    expect(validateDeviceName('')).toEqual({ error: 'name_required' });
    expect(validateDeviceName('x'.repeat(80))).toEqual({ value: 'x'.repeat(80) });
    expect(validateDeviceName('x'.repeat(81))).toEqual({ error: 'name_too_long' });
  });
});

describe('validateCustomType', () => {
  it('nom ET unité requis ; limites alignées sur la base (80 caractères pour le nom)', () => {
    expect(validateCustomType('Mon capteur', 'u')).toEqual({ value: { label: 'Mon capteur', unit: 'u' } });
    expect(validateCustomType('  Mon capteur ', ' ml ')).toEqual({
      value: { label: 'Mon capteur', unit: 'ml' },
    });
    expect(validateCustomType('', 'u')).toEqual({ error: 'type_name_required' });
    expect(validateCustomType('Mon capteur', '  ')).toEqual({ error: 'unit_required' });
    expect(validateCustomType('x'.repeat(81), 'u')).toEqual({ error: 'type_name_too_long' });
    expect(validateCustomType('Mon capteur', 'u'.repeat(21))).toEqual({ error: 'unit_too_long' });
  });
  it('le nom manquant est signalé avant l’unité', () => {
    expect(validateCustomType('', '')).toEqual({ error: 'type_name_required' });
  });
});
