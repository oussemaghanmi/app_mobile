// Section « Alertes de sécurité » des Paramètres (#116).
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AlertPushSection } from './AlertPushSection';
import * as push from '../push';

vi.mock('../push', () => ({ pushSupported: vi.fn(), pushPermission: vi.fn(), enablePushAlerts: vi.fn() }));
const m = vi.mocked(push);

describe('<AlertPushSection />', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.pushSupported.mockReturnValue(true);
    m.pushPermission.mockResolvedValue('prompt');
  });

  it("hors Android : rien n'est affiché", () => {
    m.pushSupported.mockReturnValue(false);
    const { container } = render(<AlertPushSection />);
    expect(container).toBeEmptyDOMElement();
  });

  it('active les notifications sur demande de la personne', async () => {
    m.enablePushAlerts.mockResolvedValue('enabled');
    render(<AlertPushSection />);
    await userEvent.click(screen.getByRole('button', { name: "Activer les notifications d'alerte" }));
    expect(m.enablePushAlerts).toHaveBeenCalledWith('Alertes de sécurité');
    expect(await screen.findByRole('status')).toHaveTextContent('activées sur ce téléphone');
  });

  it('refus ou indisponibilité : message clair', async () => {
    m.enablePushAlerts.mockResolvedValue('denied');
    render(<AlertPushSection />);
    await userEvent.click(screen.getByRole('button', { name: "Activer les notifications d'alerte" }));
    expect(await screen.findByRole('alert')).toHaveTextContent('bloquées');
  });
});
