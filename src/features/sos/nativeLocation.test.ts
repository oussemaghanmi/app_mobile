import { describe, expect, it, vi } from 'vitest';
import { nativeLocationProvider } from './nativeLocation';

type Cb = (arg: never) => void;

function fakePlugin(opts: { startError?: { code: string } } = {}) {
  const listeners: Record<string, Cb[]> = {};
  const removed: string[] = [];
  const plugin = {
    start: vi.fn(async () => {
      if (opts.startError) throw Object.assign(new Error(opts.startError.code), opts.startError);
    }),
    stop: vi.fn(async () => undefined),
    addListener: vi.fn(async (event: string, cb: Cb) => {
      (listeners[event] ??= []).push(cb);
      return {
        remove: async () => {
          removed.push(event);
          listeners[event] = (listeners[event] ?? []).filter((c) => c !== cb);
        },
      };
    }),
  };
  const emit = (event: string, arg: unknown) => (listeners[event] ?? []).forEach((cb) => cb(arg as never));
  return { plugin, emit, removed, listeners };
}

const texts = { title: 'T', body: 'B', channelName: 'C' };
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('nativeLocationProvider (#139)', () => {
  it('démarre le service avec les textes traduits et transmet les positions arrondies', async () => {
    const f = fakePlugin();
    const onPosition = vi.fn();
    const stop = nativeLocationProvider(texts, f.plugin as never).start(onPosition, vi.fn());
    await tick();
    expect(f.plugin.start).toHaveBeenCalledWith(texts);
    f.emit('position', { lat: 36.80649123, lng: 10.18152987, accuracy: 12.7 });
    expect(onPosition).toHaveBeenCalledWith({ lat: 36.806491, lng: 10.18153, accuracy: 13 });
    f.emit('position', { lat: 1, lng: 2 });
    expect(onPosition).toHaveBeenLastCalledWith({ lat: 1, lng: 2, accuracy: null });
    stop();
  });

  it('l’arrêt coupe le service et retire les écouteurs', async () => {
    const f = fakePlugin();
    const stop = nativeLocationProvider(texts, f.plugin as never).start(vi.fn(), vi.fn());
    await tick();
    stop();
    await tick();
    expect(f.plugin.stop).toHaveBeenCalled();
    expect(f.removed.sort()).toEqual(['error', 'position']);
  });

  it('permission refusée → erreur « denied », aucune position', async () => {
    const f = fakePlugin({ startError: { code: 'denied' } });
    const onPosition = vi.fn();
    const onError = vi.fn();
    nativeLocationProvider(texts, f.plugin as never).start(onPosition, onError);
    await tick();
    expect(onError).toHaveBeenCalledWith('denied');
    expect(f.listeners.position).toEqual([]);
    expect(onPosition).not.toHaveBeenCalled();
  });

  it('erreur du service (GPS coupé) → « unavailable »', async () => {
    const f = fakePlugin();
    const onError = vi.fn();
    nativeLocationProvider(texts, f.plugin as never).start(vi.fn(), onError);
    await tick();
    f.emit('error', { code: 'gps_off' });
    expect(onError).toHaveBeenCalledWith('unavailable');
  });

  it('arrêt demandé avant la fin du démarrage : le service est coupé aussitôt', async () => {
    const f = fakePlugin();
    const stop = nativeLocationProvider(texts, f.plugin as never).start(vi.fn(), vi.fn());
    stop();
    await tick();
    expect(f.plugin.start).not.toHaveBeenCalled();
    expect(f.plugin.stop).toHaveBeenCalled();
  });
});
