import { afterEach, describe, expect, it, vi } from 'vitest';
import { habitEnabled, readLastShown, setHabitEnabled, writeLastShown } from './habitPrefs';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('préférences du changement par rapport à l’habitude', () => {
  it('activé par défaut, désactivable, réactivable', () => {
    expect(habitEnabled('p1')).toBe(true);
    setHabitEnabled('p1', false);
    expect(habitEnabled('p1')).toBe(false);
    setHabitEnabled('p1', true);
    expect(habitEnabled('p1')).toBe(true);
  });

  it('propre à chaque compte : deux personnes sur le même appareil ne se mélangent pas', () => {
    setHabitEnabled('p1', false);
    writeLastShown('p1', '2026-11-30');
    expect(habitEnabled('p2')).toBe(true);
    expect(readLastShown('p2')).toBeNull();
  });

  it('mémorise la date du dernier signal montré', () => {
    expect(readLastShown('p1')).toBeNull();
    writeLastShown('p1', '2026-11-30');
    expect(readLastShown('p1')).toBe('2026-11-30');
  });

  it('stockage indisponible : aucune erreur, fonction activée, aucune date', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('indisponible');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('indisponible');
    });
    expect(habitEnabled('p1')).toBe(true);
    expect(readLastShown('p1')).toBeNull();
    expect(() => setHabitEnabled('p1', false)).not.toThrow();
    expect(() => writeLastShown('p1', '2026-11-30')).not.toThrow();
  });
});
