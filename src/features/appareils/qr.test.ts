// Lecture des QR d'appareils (#137) : inscription CrohnCare, identifiant GS1 (UDI), adresses jamais ouvertes.
import { enrollmentPayload, isValidGtin, parseQr } from './qr';
import { FALLBACK_CONNECTIONS, identifyDevice, type DeviceModel } from './catalog';

const TOKEN = 'ABCDEFGHJKMNPQRSTUVWXYZ234567892';
// GTIN d'exemple des documents GS1 (clé de contrôle valide)
const GTIN = '09506000134352';

describe("QR d'inscription CrohnCare", () => {
  it("relit le jeton du QR qu'il produit", () => {
    expect(parseQr(enrollmentPayload(TOKEN))).toEqual({ kind: 'enrollment', token: TOKEN });
  });
  it('tolère la casse et les espaces', () => {
    expect(parseQr(`  croncare-enroll:1:${TOKEN.toLowerCase()} `)).toEqual({
      kind: 'enrollment',
      token: TOKEN,
    });
  });
  it('refuse un jeton mal formé', () => {
    expect(parseQr('CRONCARE-ENROLL:1:COURT').kind).toBe('unknown');
    expect(parseQr(`CRONCARE-ENROLL:1:${'0'.repeat(32)}`).kind).toBe('unknown'); // caractère ambigu
  });
});

describe("Identifiant d'appareil GS1", () => {
  it('vérifie la clé de contrôle', () => {
    expect(isValidGtin(GTIN)).toBe(true);
    expect(isValidGtin('09506000134353')).toBe(false);
    expect(isValidGtin('12345')).toBe(false);
  });
  it('lit la forme entre parenthèses', () => {
    expect(parseQr(`(01)${GTIN}(21)SN-42`)).toEqual({ kind: 'device', gtin: GTIN, serial: 'SN-42' });
  });
  it('lit la chaîne brute avec séparateur FNC1 et identifiant de symbologie', () => {
    expect(parseQr(`]d201${GTIN}17261231\u001d21ABC123`)).toEqual({
      kind: 'device',
      gtin: GTIN,
      serial: 'ABC123',
    });
    expect(parseQr(`01${GTIN}21XYZ`)).toEqual({ kind: 'device', gtin: GTIN, serial: 'XYZ' });
  });
  it("lit un lien numérique GS1 sans l'ouvrir", () => {
    expect(parseQr(`https://id.gs1.org/01/${GTIN}/21/S%201`)).toEqual({
      kind: 'device',
      gtin: GTIN,
      serial: 'S 1',
    });
  });
  it('normalise un GTIN-13 sur 14 chiffres', () => {
    expect(parseQr('(01)9506000134352')).toEqual({ kind: 'device', gtin: GTIN });
  });
  it("un GTIN invalide n'est pas un appareil", () => {
    expect(parseQr('(01)09506000134353').kind).toBe('unknown');
  });
});

describe('Autres contenus', () => {
  it('une adresse est seulement renvoyée pour affichage', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(parseQr('https://fabricant.example/app')).toEqual({
      kind: 'url',
      url: 'https://fabricant.example/app',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
  it('un texte quelconque est inconnu', () => {
    expect(parseQr('bonjour')).toEqual({ kind: 'unknown', text: 'bonjour' });
  });
});

describe("Identification d'un modèle", () => {
  const catalog: DeviceModel[] = [{ gtin: GTIN, name: 'Tensiomètre testé', connection: 'ble_standard' }];
  it('modèle connu : moyen de connexion proposé', () => {
    expect(identifyDevice(parseQr(`(01)${GTIN}(21)A1`), catalog)).toEqual({
      status: 'supported',
      model: catalog[0],
      serial: 'A1',
    });
  });
  it('modèle inconnu : non supporté, repli sans matériel', () => {
    expect(identifyDevice(parseQr(`(01)${GTIN}`), [])).toEqual({ status: 'unsupported', gtin: GTIN });
    expect(FALLBACK_CONNECTIONS).toEqual(['screen_scan', 'manual']);
  });
  it("la liste par défaut est vide tant que l'équipe n'a testé aucun modèle", () => {
    expect(identifyDevice(parseQr(`(01)${GTIN}`)).status).toBe('unsupported');
  });
  it("un QR d'inscription n'est pas un modèle", () => {
    expect(identifyDevice(parseQr(enrollmentPayload(TOKEN)), catalog)).toEqual({ status: 'not_a_device' });
  });
});
