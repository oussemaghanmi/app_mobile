import { describe, expect, it, vi } from 'vitest';
import { nextStep, toNativeZones, type MonitorStatus } from './logic';
import { refreshMonitoredZones, startMonitoring, stopMonitoring } from './monitor';
import type { ZoneMonitorPlugin } from './native';

const st = (over: Partial<MonitorStatus> = {}): MonitorStatus => ({
  configured: false,
  zones: 0,
  foreground: true,
  background: true,
  ...over,
});

function fakePlugin(initial: MonitorStatus, after: { fg?: boolean; bg?: boolean } = {}) {
  let s = { ...initial };
  const plugin = {
    status: vi.fn(async () => s),
    requestForeground: vi.fn(async () => (s = { ...s, foreground: after.fg ?? s.foreground })),
    requestBackground: vi.fn(async () => (s = { ...s, background: after.bg ?? s.background })),
    start: vi.fn(async () => (s = { ...s, configured: true })),
    updateZones: vi.fn(async () => s),
    stop: vi.fn(async () => (s = { ...s, configured: false })),
  } satisfies ZoneMonitorPlugin;
  return plugin;
}

const zoneRow = { id: 'z1', center_lat: '36.8', center_lng: 10.18, radius_m: 200 };
const texts = { exitTitle: 'T', exitBody: 'B', channelName: 'C' };

describe('logique (#119)', () => {
  it('zones : conversion, valeurs aberrantes écartées, 20 au plus', () => {
    expect(toNativeZones([zoneRow])).toEqual([{ id: 'z1', lat: 36.8, lng: 10.18, radius: 200 }]);
    expect(
      toNativeZones([
        { ...zoneRow, center_lat: 'x' },
        { ...zoneRow, radius_m: 50 },
      ]),
    ).toEqual([]);
    expect(toNativeZones(Array.from({ length: 25 }, (_, i) => ({ ...zoneRow, id: `z${i}` })))).toHaveLength(
      20,
    );
  });
  it('parcours : position pendant l’utilisation, puis « Toujours »', () => {
    expect(nextStep(st({ foreground: false, background: false }))).toBe('foreground');
    expect(nextStep(st({ background: false }))).toBe('background');
    expect(nextStep(st())).toBe('ready');
  });
});

describe('startMonitoring (#119)', () => {
  it('demande d’abord la position, puis « Toujours », puis crée la clé et démarre', async () => {
    const plugin = fakePlugin(st({ foreground: false, background: false }), { fg: true, bg: true });
    const deps = {
      activeZones: vi.fn(async () => [zoneRow]),
      createMonitoringKey: vi.fn(async () => 'k'.repeat(64)),
    };
    expect(await startMonitoring('p1', texts, plugin, deps)).toBe('started');
    expect(plugin.requestForeground.mock.invocationCallOrder[0]).toBeLessThan(
      plugin.requestBackground.mock.invocationCallOrder[0],
    );
    expect(plugin.start).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'k'.repeat(64),
        zones: [{ id: 'z1', lat: 36.8, lng: 10.18, radius: 200 }],
        ...texts,
      }),
    );
  });

  it('position refusée : rien n’est créé ni démarré (aucun contournement)', async () => {
    const plugin = fakePlugin(st({ foreground: false, background: false }), { fg: false });
    const deps = { activeZones: vi.fn(), createMonitoringKey: vi.fn() };
    expect(await startMonitoring('p1', texts, plugin, deps)).toBe('foreground_denied');
    expect(plugin.requestBackground).not.toHaveBeenCalled();
    expect(deps.createMonitoringKey).not.toHaveBeenCalled();
    expect(plugin.start).not.toHaveBeenCalled();
  });

  it('« Toujours » refusé : surveillance désactivée, aucune clé', async () => {
    const plugin = fakePlugin(st({ background: false }), { bg: false });
    const deps = { activeZones: vi.fn(), createMonitoringKey: vi.fn() };
    expect(await startMonitoring('p1', texts, plugin, deps)).toBe('background_denied');
    expect(deps.createMonitoringKey).not.toHaveBeenCalled();
  });

  it('aucune zone active : pas de clé créée', async () => {
    const plugin = fakePlugin(st());
    const deps = { activeZones: vi.fn(async () => []), createMonitoringKey: vi.fn() };
    expect(await startMonitoring('p1', texts, plugin, deps)).toBe('no_zones');
    expect(deps.createMonitoringKey).not.toHaveBeenCalled();
  });

  it('localisation coupée (refus du système) : « unavailable »', async () => {
    const plugin = fakePlugin(st());
    plugin.start.mockRejectedValueOnce(new Error('unavailable'));
    const deps = { activeZones: vi.fn(async () => [zoneRow]), createMonitoringKey: vi.fn(async () => 'k') };
    expect(await startMonitoring('p1', texts, plugin, deps)).toBe('unavailable');
  });
});

describe('arrêt et mise à jour (#119)', () => {
  it('arrêt : le téléphone oublie tout, puis la clé est supprimée de la base', async () => {
    const plugin = fakePlugin(st({ configured: true }));
    const deps = { deleteMonitoringKey: vi.fn(async () => undefined) };
    await stopMonitoring('p1', plugin, deps, true);
    expect(plugin.stop).toHaveBeenCalled();
    expect(deps.deleteMonitoringKey).toHaveBeenCalledWith('p1');
  });
  it('hors Android : rien', async () => {
    const plugin = fakePlugin(st());
    await stopMonitoring('p1', plugin, { deleteMonitoringKey: vi.fn() }, false);
    expect(plugin.stop).not.toHaveBeenCalled();
  });
  it('ouverture : zones mises à jour seulement si la surveillance tourne', async () => {
    const off = fakePlugin(st());
    await refreshMonitoredZones('p1', off, { activeZones: vi.fn(async () => [zoneRow]) }, true);
    expect(off.updateZones).not.toHaveBeenCalled();
    const on = fakePlugin(st({ configured: true }));
    await refreshMonitoredZones('p1', on, { activeZones: vi.fn(async () => [zoneRow]) }, true);
    expect(on.updateZones).toHaveBeenCalledWith({
      zones: [{ id: 'z1', lat: 36.8, lng: 10.18, radius: 200 }],
    });
  });
});

describe('iOS : 20 régions au plus, les plus proches (#147)', () => {
  it('distance : environ 1,11 km pour 0,01° de latitude', async () => {
    const { distanceMeters } = await import('./logic');
    expect(Math.round(distanceMeters({ lat: 36.8, lng: 10.18 }, { lat: 36.81, lng: 10.18 }) / 10)).toBe(111);
  });

  it('plus de 20 zones et une position connue : les 20 plus proches (par le bord), dans l’ordre', async () => {
    const { nearestZones } = await import('./logic');
    const zones = Array.from({ length: 25 }, (_, i) => ({
      id: `z${i}`,
      lat: 36.8 + i * 0.01,
      lng: 10.18,
      radius: 100,
    }));
    const near = { lat: 36.8 + 24 * 0.01, lng: 10.18 }; // près de la dernière zone
    const kept = nearestZones(zones, near);
    expect(kept).toHaveLength(20);
    expect(kept[0].id).toBe('z24');
    expect(kept.map((z) => z.id)).not.toContain('z0');
  });

  it('20 zones ou moins, ou aucune position : inchangé (20 premières)', async () => {
    const { nearestZones } = await import('./logic');
    const few = [{ id: 'a', lat: 1, lng: 1, radius: 100 }];
    expect(nearestZones(few, { lat: 0, lng: 0 })).toEqual(few);
    const many = Array.from({ length: 25 }, (_, i) => ({ id: `z${i}`, lat: i, lng: 0, radius: 100 }));
    expect(nearestZones(many).map((z) => z.id)).toEqual(many.slice(0, 20).map((z) => z.id));
  });
});
