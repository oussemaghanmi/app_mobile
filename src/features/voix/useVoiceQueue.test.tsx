import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { flushVoiceQueue, auth } = vi.hoisted(() => ({
  flushVoiceQueue: vi.fn(),
  auth: { profile: { id: 'p1', role: 'patient' } as { id: string; role: string } | null },
}));
vi.mock('./queue', () => ({ flushVoiceQueue }));
vi.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ profile: auth.profile }) }));
import { useVoiceQueue } from './useVoiceQueue';

beforeEach(() => {
  flushVoiceQueue.mockReset().mockResolvedValue(0);
  auth.profile = { id: 'p1', role: 'patient' };
});
afterEach(() => vi.restoreAllMocks());

describe('useVoiceQueue', () => {
  it('à l’ouverture, en ligne : rejoue la file de CE compte', () => {
    renderHook(() => useVoiceQueue());
    expect(flushVoiceQueue).toHaveBeenCalledWith('p1');
  });
  it('au retour de la connexion : rejoue', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderHook(() => useVoiceQueue());
    expect(flushVoiceQueue).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('online'));
    expect(flushVoiceQueue).toHaveBeenCalledTimes(1);
  });
  it('un soignant, ou personne de connecté : rien n’est rejoué', () => {
    auth.profile = { id: 'd1', role: 'doctor' };
    renderHook(() => useVoiceQueue());
    auth.profile = null;
    renderHook(() => useVoiceQueue());
    window.dispatchEvent(new Event('online'));
    expect(flushVoiceQueue).not.toHaveBeenCalled();
  });
  it('un échec du rejeu ne casse pas l’application', async () => {
    flushVoiceQueue.mockRejectedValue(new Error('boom'));
    expect(() => renderHook(() => useVoiceQueue())).not.toThrow();
  });
  it('à la fermeture, l’écoute du retour de connexion est retirée', () => {
    const { unmount } = renderHook(() => useVoiceQueue());
    unmount();
    flushVoiceQueue.mockClear();
    window.dispatchEvent(new Event('online'));
    expect(flushVoiceQueue).not.toHaveBeenCalled();
  });
});
