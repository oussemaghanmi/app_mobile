// Écran « Allez-vous bien ? » (#120) : « Oui » acquitte ; « Non » acquitte, prévient le cercle et ouvre le 190.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import CheckinScreen from './CheckinScreen';
import * as api from '../api';
import { sendAlert } from '@/features/alertes/api';

vi.mock('../api', () => ({ currentCheckin: vi.fn(), answerCheckin: vi.fn() }));
vi.mock('@/features/alertes/api', () => ({ sendAlert: vi.fn() }));
const m = vi.mocked(api);
const alert = vi.mocked(sendAlert);

const renderScreen = () =>
  render(
    <MemoryRouter>
      <CheckinScreen />
    </MemoryRouter>,
  );
const pending = { id: 'c1' } as Awaited<ReturnType<typeof api.currentCheckin>>;

describe('<CheckinScreen />', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rien en attente : message neutre et limite affichée', async () => {
    m.currentCheckin.mockResolvedValue(null);
    renderScreen();
    expect(await screen.findByText(/Aucune vérification en attente/)).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('peut se tromper');
  });

  it('« Oui » acquitte sans alerte', async () => {
    m.currentCheckin.mockResolvedValue(pending);
    m.answerCheckin.mockResolvedValue(null);
    renderScreen();
    await userEvent.click(await screen.findByRole('button', { name: /Oui, tout va bien/ }));
    expect(m.answerCheckin).toHaveBeenCalledWith('c1', true);
    expect(alert).not.toHaveBeenCalled();
    expect(await screen.findByText(/c'est noté/)).toBeInTheDocument();
  });

  it('« Non » : lien vers le 190, acquittement et alerte du cercle', async () => {
    m.currentCheckin.mockResolvedValue(pending);
    m.answerCheckin.mockResolvedValue('event-sos');
    alert.mockResolvedValue({ sent: 1, failed: 0, removed: 0 });
    renderScreen();
    const help = await screen.findByRole('link', { name: /Non, appeler les urgences/ });
    expect(help).toHaveAttribute('href', 'tel:190');
    await userEvent.click(help);
    expect(m.answerCheckin).toHaveBeenCalledWith('c1', false);
    expect(alert).toHaveBeenCalledWith('event-sos');
    expect(await screen.findByText(/Vos proches ont été prévenus/)).toBeInTheDocument();
  });
});
