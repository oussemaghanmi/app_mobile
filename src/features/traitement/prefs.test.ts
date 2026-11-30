import { explainEnabled, setExplainEnabled } from './prefs';

afterEach(() => localStorage.clear());

describe('consentement « Mon traitement expliqué »', () => {
  it('désactivé par défaut', () => {
    expect(explainEnabled('p1')).toBe(false);
  });
  it('activé puis désactivé, par compte', () => {
    setExplainEnabled('p1', true);
    expect(explainEnabled('p1')).toBe(true);
    expect(explainEnabled('p2')).toBe(false);
    setExplainEnabled('p1', false);
    expect(explainEnabled('p1')).toBe(false);
  });
  it('stockage indisponible : jamais d’erreur, fonction éteinte', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('indisponible');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('indisponible');
    });
    expect(explainEnabled('p1')).toBe(false);
    expect(() => setExplainEnabled('p1', true)).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });
});
