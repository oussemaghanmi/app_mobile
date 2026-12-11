// Écran SOS (#139) : confirmation en deux étapes, partage de position seulement avec consentement, arrêt,
// permission refusée, service de notification absent, hors ligne.
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { clearQueue } from '@/lib/offlineQueue';
import SosScreen from './SosScreen';
import * as api from '../api';
import type { LocationError, LocationProvider, Position } from '../location';

vi.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ profile: { id: 'patient-1' } }) }));
vi.mock('../api', () => ({
  setLocationSharing: vi.fn(),
  openSosEvent: vi.fn(),
  sendAlert: vi.fn(),
  closeEvent: vi.fn(),
  sendPosition: vi.fn(),
}));
const m = vi.mocked(api);
const notifySos = vi.hoisted(() => vi.fn((_t: { title: string; body: string }) => Promise.resolve()));
vi.mock('../notifications', () => ({ notifySos }));

function fakeLocation() {
  const ctl: { push?: (p: Position) => void; fail?: (e: LocationError) => void; stopped: boolean } = {
    stopped: false,
  };
  const provider: LocationProvider = {
    start: (onPosition, onError) => {
      ctl.push = onPosition;
      ctl.fail = onError;
      return () => {
        ctl.stopped = true;
      };
    },
  };
  return { provider, ctl, start: vi.spyOn(provider, 'start') };
}

const renderSos = (provider?: LocationProvider) =>
  render(
    <MemoryRouter>
      <SosScreen location={provider} />
    </MemoryRouter>,
  );

const setOnline = (value: boolean) =>
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });

describe('<SosScreen />', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearQueue();
    setOnline(true);
    m.openSosEvent.mockResolvedValue('event-1');
    m.sendAlert.mockResolvedValue({ sent: 2, failed: 0, removed: 0 });
    m.closeEvent.mockResolvedValue();
    m.setLocationSharing.mockResolvedValue();
    m.sendPosition.mockResolvedValue();
  });

  it('affiche la limite et le 190, et un premier appui ne déclenche rien', async () => {
    renderSos();
    expect(screen.getByRole('note')).toHaveTextContent("ne remplace pas un service d'urgence");
    expect(screen.getByRole('link', { name: /190/ })).toHaveAttribute('href', 'tel:190');
    await userEvent.click(screen.getByRole('button', { name: 'Déclencher une alerte SOS' }));
    expect(screen.getByRole('heading', { name: 'Envoyer une alerte ?' })).toBeInTheDocument();
    expect(m.openSosEvent).not.toHaveBeenCalled();
  });

  it('annuler ne déclenche rien', async () => {
    renderSos();
    await userEvent.click(screen.getByRole('button', { name: 'Déclencher une alerte SOS' }));
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(m.openSosEvent).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Déclencher une alerte SOS' })).toBeInTheDocument();
  });

  it('sans consentement : alerte envoyée, aucune position partagée', async () => {
    const loc = fakeLocation();
    renderSos(loc.provider);
    await userEvent.click(screen.getByRole('button', { name: 'Déclencher une alerte SOS' }));
    await userEvent.click(screen.getByRole('button', { name: 'Prévenir mes proches' }));
    expect(await screen.findByRole('heading', { name: 'Alerte en cours' })).toBeInTheDocument();
    expect(m.sendAlert).toHaveBeenCalledWith('event-1');
    expect(screen.getByText('Proches prévenus : 2')).toBeInTheDocument();
    expect(m.setLocationSharing).not.toHaveBeenCalled();
    expect(loc.start).not.toHaveBeenCalled();
  });

  it("avec consentement : position partagée, envois espacés, arrêt qui ferme l'événement", async () => {
    const loc = fakeLocation();
    renderSos(loc.provider);
    await userEvent.click(screen.getByRole('button', { name: 'Déclencher une alerte SOS' }));
    await userEvent.click(screen.getByLabelText("Partager ma position pendant l'alerte"));
    await userEvent.click(screen.getByRole('button', { name: 'Prévenir mes proches' }));
    expect(await screen.findByText(/Votre position est partagée/)).toBeInTheDocument();
    expect(m.setLocationSharing).toHaveBeenCalledWith('patient-1', true);
    act(() => {
      loc.ctl.push!({ lat: 36.8, lng: 10.18, accuracy: 12 });
      loc.ctl.push!({ lat: 36.81, lng: 10.19, accuracy: 12 }); // trop tôt : ignorée
    });
    expect(m.sendPosition).toHaveBeenCalledTimes(1);
    expect(m.sendPosition).toHaveBeenCalledWith('event-1', { lat: 36.8, lng: 10.18, accuracy: 12 });
    await userEvent.click(screen.getByRole('button', { name: "Arrêter l'alerte" }));
    expect(m.closeEvent).toHaveBeenCalledWith('event-1');
    expect(loc.ctl.stopped).toBe(true);
    expect(await screen.findByText(/Alerte arrêtée/)).toBeInTheDocument();
  });

  it('autorisation de localisation refusée : message clair, plus de suivi', async () => {
    const loc = fakeLocation();
    renderSos(loc.provider);
    await userEvent.click(screen.getByRole('button', { name: 'Déclencher une alerte SOS' }));
    await userEvent.click(screen.getByLabelText("Partager ma position pendant l'alerte"));
    await userEvent.click(screen.getByRole('button', { name: 'Prévenir mes proches' }));
    await screen.findByRole('heading', { name: 'Alerte en cours' });
    act(() => loc.ctl.fail!('denied'));
    expect(screen.getByText(/l'autorisation de localisation a été refusée/)).toBeInTheDocument();
    expect(loc.ctl.stopped).toBe(true);
    expect(m.sendPosition).not.toHaveBeenCalled();
  });

  it("notifications pas encore configurées : l'alerte est quand même ouverte, la personne est informée", async () => {
    m.sendAlert.mockRejectedValue(new Error('not_configured'));
    renderSos();
    await userEvent.click(screen.getByRole('button', { name: 'Déclencher une alerte SOS' }));
    await userEvent.click(screen.getByRole('button', { name: 'Prévenir mes proches' }));
    expect(await screen.findByText(/pas encore disponibles/)).toBeInTheDocument();
  });

  it('hors ligne : mise en file, puis envoyée une seule fois au retour du réseau', async () => {
    setOnline(false);
    renderSos();
    await userEvent.click(screen.getByRole('button', { name: 'Déclencher une alerte SOS' }));
    await userEvent.click(screen.getByRole('button', { name: 'Prévenir mes proches' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Pas de connexion');
    expect(m.openSosEvent).not.toHaveBeenCalled();
    setOnline(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('online'));
    });
    expect(await screen.findByRole('heading', { name: 'Alerte en cours' })).toBeInTheDocument();
    expect(m.openSosEvent).toHaveBeenCalledTimes(1);
    // Notification locale : « en attente », puis « envoyée » une seule fois.
    expect(notifySos.mock.calls.map((c) => c[0].title)).toEqual([
      'Alerte SOS en attente',
      'Alerte SOS envoyée',
    ]);
  });
});
