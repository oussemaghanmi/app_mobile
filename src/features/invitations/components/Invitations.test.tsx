// Codes d'invitation (ADR-0031) : le soignant crée un code, le patient ou le futur soignant le saisit.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { InviteSection } from './InviteSection';
import { RedeemInvitationSection } from './RedeemInvitationSection';
import { createInvitation, deleteInvitation, fetchMyInvitations, redeemInvitation } from '../api';
import { ApiError } from '@/lib/errors';

vi.mock('../api', () => ({
  createInvitation: vi.fn(() => Promise.resolve('ABCD-EFGH')),
  redeemInvitation: vi.fn(() => Promise.resolve('nurse')),
  fetchMyInvitations: vi.fn(() => Promise.resolve([])),
  deleteInvitation: vi.fn(() => Promise.resolve()),
}));
const refreshProfile = vi.fn(() => Promise.resolve());
vi.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ refreshProfile }) }));

const future = new Date(Date.now() + 86_400_000).toISOString();

beforeEach(() => {
  vi.clearAllMocks();
});

describe('<InviteSection />', () => {
  it('médecin : crée un code infirmier qui partage ses patients et l’affiche', async () => {
    render(<InviteSection userRole="doctor" />);
    await userEvent.click(screen.getByLabelText('Un infirmier ou une infirmière'));
    expect(screen.getByLabelText('Lui confier aussi mes patients')).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Créer un code' }));
    expect(createInvitation).toHaveBeenCalledWith('nurse', true);
    expect(await screen.findByText('ABCD-EFGH')).toBeInTheDocument();
  });

  it('médecin : un code patient ne partage jamais de patients', async () => {
    render(<InviteSection userRole="doctor" />);
    expect(screen.queryByLabelText('Lui confier aussi mes patients')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Créer un code' }));
    expect(createInvitation).toHaveBeenCalledWith('patient', false);
  });

  it('infirmier : ne propose que le code patient', () => {
    render(<InviteSection userRole="nurse" />);
    expect(screen.queryByLabelText('Un médecin')).not.toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('affiche la limite de 20 codes', async () => {
    vi.mocked(createInvitation).mockRejectedValueOnce(new ApiError('too_many_invitations'));
    render(<InviteSection userRole="nurse" />);
    await userEvent.click(screen.getByRole('button', { name: 'Créer un code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('20 codes actifs');
  });

  it('retire un code actif après confirmation', async () => {
    vi.mocked(fetchMyInvitations).mockResolvedValue([
      {
        id: 'i1',
        kind: 'patient',
        share_patients: false,
        created_at: new Date().toISOString(),
        expires_at: future,
        used_at: null,
      },
    ]);
    render(<InviteSection userRole="nurse" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Retirer' }));
    expect(deleteInvitation).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole('button', { name: 'Retirer' });
    await userEvent.click(buttons[buttons.length - 1]);
    expect(deleteInvitation).toHaveBeenCalledWith('i1');
  });
});

describe('<RedeemInvitationSection />', () => {
  const renderAt = () =>
    render(
      <MemoryRouter initialEntries={['/patient/settings']}>
        <Routes>
          <Route path="/patient/settings" element={<RedeemInvitationSection />} />
          <Route path="/nurse" element={<p>espace infirmier</p>} />
        </Routes>
      </MemoryRouter>,
    );

  it('code infirmier : recharge le profil puis ouvre l’espace infirmier', async () => {
    renderAt();
    await userEvent.type(screen.getByLabelText("Code d'invitation"), 'abcd-efgh');
    await userEvent.click(screen.getByRole('button', { name: 'Valider le code' }));
    expect(redeemInvitation).toHaveBeenCalledWith('abcd-efgh');
    expect(refreshProfile).toHaveBeenCalled();
    expect(await screen.findByText('espace infirmier')).toBeInTheDocument();
  });

  it('code patient : confirme le lien avec le soignant', async () => {
    vi.mocked(redeemInvitation).mockResolvedValueOnce('patient');
    renderAt();
    await userEvent.type(screen.getByLabelText("Code d'invitation"), 'ABCDEFGH');
    await userEvent.click(screen.getByRole('button', { name: 'Valider le code' }));
    expect(await screen.findByRole('status')).toHaveTextContent('votre soignant peut maintenant suivre');
  });

  it('code invalide : message clair, pas de changement d’écran', async () => {
    vi.mocked(redeemInvitation).mockRejectedValueOnce(new ApiError('invalid_invitation'));
    renderAt();
    await userEvent.type(screen.getByLabelText("Code d'invitation"), 'ZZZZ-ZZZZ');
    await userEvent.click(screen.getByRole('button', { name: 'Valider le code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Code inconnu, expiré ou déjà utilisé');
    expect(refreshProfile).not.toHaveBeenCalled();
  });
});
