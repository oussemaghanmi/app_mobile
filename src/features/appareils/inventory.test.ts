// Liste et retrait des appareils enregistrés (#126) : lecture de la personne (RLS) et suppression ciblée.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<[string, unknown[]]> = [];
let result: { data: unknown; error: { message: string } | null } = { data: [], error: null };
const chain: Record<string, unknown> = {};
for (const m of ['select', 'delete', 'eq', 'order'])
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

import { deleteDevice, listDevices } from './api';

beforeEach(() => {
  calls.length = 0;
  result = { data: [], error: null };
});

describe('appareils/api — inventaire', () => {
  it('liste les appareils, le plus récent d’abord', async () => {
    result = {
      data: [
        {
          id: 'd1',
          display_name: 'Montre',
          connection: 'health_connect',
          last_sync_at: '2026-11-29T10:00:00Z',
        },
      ],
      error: null,
    };
    expect(await listDevices()).toEqual([
      { id: 'd1', displayName: 'Montre', connection: 'health_connect', lastSyncAt: '2026-11-29T10:00:00Z' },
    ]);
    expect(calls[0]).toEqual(['from', ['health_devices']]);
    expect(calls).toContainEqual(['order', ['created_at', { ascending: false }]]);
  });

  it('retire un appareil par son identifiant', async () => {
    await deleteDevice('d1');
    expect(calls.map((c) => c[0])).toEqual(['from', 'delete', 'eq']);
    expect(calls[2]).toEqual(['eq', ['id', 'd1']]);
  });

  it('une erreur de la base remonte', async () => {
    result = { data: null, error: { message: 'boom' } };
    await expect(deleteDevice('d1')).rejects.toThrow();
    await expect(listDevices()).rejects.toThrow();
  });
});
