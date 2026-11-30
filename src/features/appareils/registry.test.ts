// Registre d'appareils et types personnalisés côté patient (#135) : contrat de la migration 0016.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<[string, unknown[]]> = [];
let result: { data: unknown; error: { message: string } | null } = { data: null, error: null };
const chain: Record<string, unknown> = {};
for (const m of ['insert', 'select', 'single'])
  chain[m] = (...a: unknown[]) => {
    calls.push([m, a]);
    return chain;
  };
(chain as { then: unknown }).then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (t: string) => {
      calls.push(['from', [t]]);
      return chain;
    },
  },
}));

import { createCustomType, registerDevice } from './api';

beforeEach(() => {
  calls.length = 0;
  result = { data: null, error: null };
});

describe('appareils/api — registre', () => {
  it('enregistre un appareil saisi à la main : nom et connexion « manual », jamais de patient_id (posé par la base)', async () => {
    result = { data: { id: 'dev-1' }, error: null };
    await expect(registerDevice('Tensiomètre du salon')).resolves.toBe('dev-1');
    expect(calls).toContainEqual(['from', ['health_devices']]);
    expect(calls).toContainEqual([
      'insert',
      [{ display_name: 'Tensiomètre du salon', connection: 'manual' }],
    ]);
  });

  it('refus de la base : erreur levée', async () => {
    result = { data: null, error: { message: 'boom' } };
    await expect(registerDevice('X')).rejects.toThrow();
  });

  it('type personnalisé : un nom, une unité, une seule valeur ; code et patient posés par la base', async () => {
    await createCustomType({ label: 'Mon capteur', unit: 'ml' });
    expect(calls).toContainEqual(['from', ['measurement_types']]);
    expect(calls).toContainEqual(['insert', [{ label: 'Mon capteur', units: ['ml'], value_count: 1 }]]);
  });

  it('type personnalisé refusé : erreur levée', async () => {
    result = { data: null, error: { message: 'boom' } };
    await expect(createCustomType({ label: 'X', unit: 'u' })).rejects.toThrow();
  });
});
