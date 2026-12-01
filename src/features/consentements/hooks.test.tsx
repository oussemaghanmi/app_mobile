import { act, renderHook, waitFor } from '@testing-library/react';
import { useFeatureConsent } from './hooks';

const { fetchConsent, saveConsent } = vi.hoisted(() => ({ fetchConsent: vi.fn(), saveConsent: vi.fn() }));
vi.mock('./api', () => ({ fetchConsent, saveConsent }));

const KEY = 'croncare.consent.p1.day_extraction';
beforeEach(() => {
  localStorage.clear();
  fetchConsent.mockReset().mockResolvedValue(null);
  saveConsent.mockReset().mockResolvedValue(undefined);
});

const mount = () => renderHook(() => useFeatureConsent('p1', 'day_extraction'));

describe('useFeatureConsent', () => {
  it('éteint par défaut (aucune ligne en base)', async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.enabled).toBe(false);
  });
  it('la base fait foi : activé en base → activé ; copie locale mise à jour', async () => {
    fetchConsent.mockResolvedValue(true);
    const { result } = mount();
    await waitFor(() => expect(result.current.enabled).toBe(true));
    expect(localStorage.getItem(KEY)).toBe('1');
  });
  it('copie locale « activé » mais aucune ligne en base : éteint, la copie est effacée (pas un consentement)', async () => {
    localStorage.setItem(KEY, '1');
    const { result } = mount();
    expect(result.current.enabled).toBe(true); // affichage immédiat en attendant la base
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.enabled).toBe(false);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
  it('base illisible : la copie locale reste affichée, erreur signalée (le serveur tranche)', async () => {
    localStorage.setItem(KEY, '1');
    fetchConsent.mockRejectedValue(new Error('hors connexion'));
    const { result } = mount();
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.error).toBe(true);
    expect(result.current.enabled).toBe(true);
  });
  it('donner : enregistré en base AVANT d’être actif', async () => {
    let release!: () => void;
    saveConsent.mockReturnValue(new Promise<void>((r) => (release = r)));
    const { result } = mount();
    await waitFor(() => expect(result.current.ready).toBe(true));
    let done!: Promise<void>;
    act(() => {
      done = result.current.set(true);
    });
    expect(result.current.enabled).toBe(false); // pas encore enregistré : pas actif
    await act(async () => {
      release();
      await done;
    });
    expect(result.current.enabled).toBe(true);
    expect(saveConsent).toHaveBeenCalledWith('p1', 'day_extraction', true);
    expect(localStorage.getItem(KEY)).toBe('1');
  });
  it('donner échoue : reste éteint, erreur', async () => {
    saveConsent.mockRejectedValue(new Error('boom'));
    const { result } = mount();
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(() => result.current.set(true));
    expect(result.current.enabled).toBe(false);
    expect(result.current.error).toBe(true);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
  it('retirer : effet immédiat à l’écran puis enregistré', async () => {
    fetchConsent.mockResolvedValue(true);
    const { result } = mount();
    await waitFor(() => expect(result.current.enabled).toBe(true));
    await act(() => result.current.set(false));
    expect(result.current.enabled).toBe(false);
    expect(saveConsent).toHaveBeenCalledWith('p1', 'day_extraction', false);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
  it('retirer échoue : revient à « activé » (la base croit le consentement actif), erreur signalée', async () => {
    fetchConsent.mockResolvedValue(true);
    saveConsent.mockRejectedValue(new Error('boom'));
    const { result } = mount();
    await waitFor(() => expect(result.current.enabled).toBe(true));
    await act(() => result.current.set(false));
    expect(result.current.enabled).toBe(true);
    expect(result.current.error).toBe(true);
  });
  it('sans identifiant de personne : éteint, rien n’est lu ni écrit', async () => {
    const { result } = renderHook(() => useFeatureConsent(undefined, 'day_extraction'));
    await act(() => result.current.set(true));
    expect(result.current.enabled).toBe(false);
    expect(fetchConsent).not.toHaveBeenCalled();
    expect(saveConsent).not.toHaveBeenCalled();
  });
});
