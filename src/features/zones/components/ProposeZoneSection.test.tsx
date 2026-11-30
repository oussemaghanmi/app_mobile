import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProposeZoneSection } from './ProposeZoneSection';
import * as api from '../api';
import * as position from '../position';

vi.mock('../api', () => ({ createZone: vi.fn() }));
vi.mock('../position', () => ({ getCurrentPosition: vi.fn() }));

describe('<ProposeZoneSection />', () => {
  it('propose une zone puis annonce qu’elle attend l’acceptation de la personne', async () => {
    vi.mocked(position.getCurrentPosition).mockResolvedValue({ lat: 36.8, lng: 10.18, accuracy: 5 });
    vi.mocked(api.createZone).mockResolvedValue('ok');
    render(<ProposeZoneSection patientId="p2" name="Amina B" />);
    expect(screen.getByText('Pour Amina B')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Proposer une zone' }));
    await userEvent.type(screen.getByLabelText('Nom de la zone'), 'Parc');
    await userEvent.click(screen.getByRole('button', { name: 'Utiliser ma position actuelle' }));
    await screen.findByText(/Position trouvée/);
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer la proposition' }));
    expect(api.createZone).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: 'p2', status: 'proposed' }),
    );
    expect(await screen.findByText(/attend l'acceptation de la personne/)).toBeInTheDocument();
  });
});
