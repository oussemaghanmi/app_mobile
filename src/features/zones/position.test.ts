import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCurrentPosition } from './position';

afterEach(() => vi.unstubAllGlobals());

const stub = (impl: (ok: PositionCallback, ko: PositionErrorCallback) => void) =>
  vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: impl } });

describe('getCurrentPosition', () => {
  it('renvoie la position arrondie', async () => {
    stub((ok) =>
      ok({ coords: { latitude: 36.8000004, longitude: 10.1800004, accuracy: 12.4 } } as GeolocationPosition),
    );
    await expect(getCurrentPosition()).resolves.toEqual({ lat: 36.8, lng: 10.18, accuracy: 12 });
  });

  it("refus de l'autorisation : « denied »", async () => {
    stub((_ok, ko) => ko({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError));
    await expect(getCurrentPosition()).rejects.toBe('denied');
  });

  it('autre erreur ou absence de géolocalisation : « unavailable »', async () => {
    stub((_ok, ko) => ko({ code: 2, PERMISSION_DENIED: 1 } as GeolocationPositionError));
    await expect(getCurrentPosition()).rejects.toBe('unavailable');
    vi.stubGlobal('navigator', {});
    await expect(getCurrentPosition()).rejects.toBe('unavailable');
  });
});
