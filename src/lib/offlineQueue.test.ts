// File d'attente hors ligne (#139).
import { clearQueue, enqueue, flush, pending } from './offlineQueue';

const action = (id: string, kind = 'sos') => ({
  id,
  kind,
  payload: { n: id },
  createdAt: '2026-11-29T10:00:00Z',
});

beforeEach(() => clearQueue());

describe('file hors ligne', () => {
  it('garde les actions et ignore un doublon', () => {
    enqueue(action('a'));
    enqueue(action('a'));
    enqueue(action('b', 'zone'));
    expect(pending().map((a) => a.id)).toEqual(['a', 'b']);
    expect(pending('sos').map((a) => a.id)).toEqual(['a']);
  });

  it('rejoue une seule fois chaque action réussie', async () => {
    enqueue(action('a'));
    enqueue(action('b'));
    const seen: string[] = [];
    expect(await flush('sos', async (a) => void seen.push(a.id))).toBe(2);
    expect(await flush('sos', async (a) => void seen.push(a.id))).toBe(0);
    expect(seen).toEqual(['a', 'b']);
    expect(pending()).toEqual([]);
  });

  it("un échec garde l'action pour le prochain retour du réseau", async () => {
    enqueue(action('a'));
    expect(await flush('sos', async () => Promise.reject(new Error('réseau')))).toBe(0);
    expect(pending().map((a) => a.id)).toEqual(['a']);
  });

  it('deux rejeux simultanés ne traitent pas deux fois la même action', async () => {
    enqueue(action('a'));
    const handler = vi.fn(async () => new Promise<void>((r) => setTimeout(r, 10)));
    await Promise.all([flush('sos', handler), flush('sos', handler)]);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
