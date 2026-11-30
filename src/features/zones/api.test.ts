// Couche d'accès des zones de sécurité (#118) : contrat de la migration 0019.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<[string, unknown]> = [];
let result: { data: unknown; error: { message: string; code?: string } | null } = { data: null, error: null };
const chain: Record<string, unknown> = {};
for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'order'])
  chain[m] = (...a: unknown[]) => {
    calls.push([m, a]);
    return chain;
  };
(chain as { then: unknown }).then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => chain, rpc: (...a: unknown[]) => rpc(...a) } }));

import { createZone, deleteZone, listZones, setZoneStatus } from './api';

beforeEach(() => {
  calls.length = 0;
  result = { data: null, error: null };
});

describe('zones/api', () => {
  it('liste les zones sans jamais demander les coordonnées du centre', async () => {
    result = {
      data: [
        {
          id: 'z1',
          patient_id: 'p1',
          name: 'Domicile',
          radius_m: 200,
          status: 'active',
          created_by: 'p1',
          created_at: '2026-11-30T10:00:00Z',
        },
      ],
      error: null,
    };
    const zones = await listZones('p1');
    expect(zones).toEqual([
      {
        id: 'z1',
        patientId: 'p1',
        name: 'Domicile',
        radiusM: 200,
        status: 'active',
        createdBy: 'p1',
        createdAt: '2026-11-30T10:00:00Z',
      },
    ]);
    const select = calls.find(([m]) => m === 'select');
    expect(String(select?.[1])).not.toMatch(/center/);
    expect(calls).toContainEqual(['eq', ['patient_id', 'p1']]);
  });

  it('crée une zone avec les colonnes du contrat', async () => {
    await expect(
      createZone({
        patientId: 'p1',
        name: 'Domicile',
        lat: 36.8,
        lng: 10.18,
        radiusM: 200,
        status: 'active',
      }),
    ).resolves.toBe('ok');
    expect(calls[0]).toEqual([
      'insert',
      [
        {
          patient_id: 'p1',
          name: 'Domicile',
          center_lat: 36.8,
          center_lng: 10.18,
          radius_m: 200,
          status: 'active',
        },
      ],
    ]);
  });

  it('traduit le refus « 20 zones actives au plus » sans exposer le message technique', async () => {
    result = { data: null, error: { message: 'safe_zones : 20 zones actives au plus', code: 'P0001' } };
    await expect(
      createZone({ patientId: 'p1', name: 'A', lat: 1, lng: 1, radiusM: 100, status: 'active' }),
    ).resolves.toBe('too_many_active');
  });

  it("autre erreur de création : 'error', jamais les coordonnées dans l'erreur", async () => {
    result = { data: null, error: { message: 'boom 36.8 10.18' } };
    await expect(
      createZone({ patientId: 'p1', name: 'A', lat: 36.8, lng: 10.18, radiusM: 100, status: 'proposed' }),
    ).resolves.toBe('error');
  });

  it('active / désactive une zone (colonne status seulement)', async () => {
    await expect(setZoneStatus('z1', 'disabled')).resolves.toBe('ok');
    expect(calls[0]).toEqual(['update', [{ status: 'disabled' }]]);
    expect(calls).toContainEqual(['eq', ['id', 'z1']]);
  });

  it("l'activation au-delà de 20 zones est signalée", async () => {
    result = { data: null, error: { message: 'safe_zones : 20 zones actives au plus', code: 'P0001' } };
    await expect(setZoneStatus('z1', 'active')).resolves.toBe('too_many_active');
  });

  it('supprime une zone', async () => {
    await deleteZone('z1');
    expect(calls[0]?.[0]).toBe('delete');
    expect(calls).toContainEqual(['eq', ['id', 'z1']]);
  });
});
