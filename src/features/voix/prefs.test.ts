import { setVoiceEnabled, voiceEnabled } from './prefs';

afterEach(() => localStorage.clear());

describe('consentement « Dites votre journée »', () => {
  it('désactivé par défaut ; activé puis retiré, par compte', () => {
    expect(voiceEnabled('p1')).toBe(false);
    setVoiceEnabled('p1', true);
    expect(voiceEnabled('p1')).toBe(true);
    expect(voiceEnabled('p2')).toBe(false);
    setVoiceEnabled('p1', false);
    expect(voiceEnabled('p1')).toBe(false);
  });
  it('stockage indisponible : jamais d’erreur, fonction éteinte', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('indisponible');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('indisponible');
    });
    expect(voiceEnabled('p1')).toBe(false);
    expect(() => setVoiceEnabled('p1', true)).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });
});
