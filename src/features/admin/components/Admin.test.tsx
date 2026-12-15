// Administration (ADR-0032) : bouton dans les Paramètres, garde de l'écran, changement de rôle confirmé.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AdminScreen from './AdminScreen';
import { AdminEntry } from './AdminEntry';
import { RequireAdmin } from './RequireAdmin';
import { changeRole, fetchIsAdmin, listUsers, setAdmin } from '../api';
import { ApiError } from '@/lib/errors';
import type { ManagedUser } from '../types';

vi.mock('../api', () => ({
  fetchIsAdmin: vi.fn(() => Promise.resolve(true)),
  listUsers: vi.fn(() => Promise.resolve([])),
  changeRole: vi.fn(() => Promise.resolve()),
  setAdmin: vi.fn(() => Promise.resolve()),
}));
const refreshProfile = vi.fn(() => Promise.resolve());
vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({
    session: { user: { id: 'me' } },
    profile: { role: 'doctor' },
    loading: false,
    refreshProfile,
  }),
}));

const ahmed: ManagedUser = {
  id: 'u1',
  first_name: 'Ahmed',
  last_name: '',
  email: 'ahmed@example.com',
  role: 'patient',
  is_admin: false,
  created_at: '2026-12-15T10:00:00Z',
};
const me: ManagedUser = {
  ...ahmed,
  id: 'me',
  first_name: 'Dr',
  email: 'dr@example.com',
  role: 'doctor',
  is_admin: true,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('<AdminEntry />', () => {
  it('visible pour un administrateur', async () => {
    render(
      <MemoryRouter>
        <AdminEntry />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole('link', { name: "Ouvrir l'administration" }),
    ).toHaveAttribute('href', '/admin');
  });

  it('absent pour un compte ordinaire', async () => {
    vi.mocked(fetchIsAdmin).mockResolvedValueOnce(false);
    render(
      <MemoryRouter>
        <AdminEntry />
      </MemoryRouter>,
    );
    await vi.waitFor(() => expect(fetchIsAdmin).toHaveBeenCalled());
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('<RequireAdmin />', () => {
  it('renvoie un non-admin vers l’accueil', async () => {
    vi.mocked(fetchIsAdmin).mockResolvedValueOnce(false);
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/" element={<p>accueil</p>} />
          <Route
            path="/admin"
            element={
              <RequireAdmin>
                <p>secret</p>
              </RequireAdmin>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('accueil')).toBeInTheDocument();
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
  });
});

describe('<AdminScreen />', () => {
  const renderScreen = () =>
    render(
      <MemoryRouter>
        <AdminScreen />
      </MemoryRouter>,
    );

  it('donne le rôle infirmier après confirmation', async () => {
    vi.mocked(listUsers).mockResolvedValue([me, ahmed]);
    renderScreen();
    expect(await screen.findByText('ahmed@example.com')).toBeInTheDocument();
    const group = screen.getByRole('group', { name: 'Rôle de Ahmed' });
    const nurse = Array.from(group.querySelectorAll('button')).find((b) => b.textContent === 'Infirmier')!;
    await userEvent.click(nurse);
    expect(changeRole).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    expect(changeRole).toHaveBeenCalledWith('u1', 'nurse');
    expect(await screen.findByRole('status')).toHaveTextContent('Ahmed a maintenant le rôle « Infirmier ».');
    expect(refreshProfile).not.toHaveBeenCalled();
  });

  it('cherche par nom ou e-mail', async () => {
    renderScreen();
    await userEvent.type(screen.getByLabelText('Rechercher un compte'), 'ahm');
    await vi.waitFor(() => expect(listUsers).toHaveBeenLastCalledWith('ahm'));
  });

  it('nomme un administrateur ; pas de bouton pour se retirer soi-même', async () => {
    vi.mocked(listUsers).mockResolvedValue([me, ahmed]);
    renderScreen();
    await screen.findByText('ahmed@example.com');
    expect(screen.getAllByRole('button', { name: 'Nommer administrateur' })).toHaveLength(1);
    expect(
      screen.queryByRole('button', { name: "Retirer l'administration" }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Nommer administrateur' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    expect(setAdmin).toHaveBeenCalledWith('u1', true);
  });

  it('affiche une erreur si la base refuse', async () => {
    vi.mocked(listUsers).mockResolvedValue([ahmed]);
    vi.mocked(changeRole).mockRejectedValueOnce(new ApiError('admin_only', '42501'));
    renderScreen();
    await screen.findByText('ahmed@example.com');
    const group = screen.getByRole('group', { name: 'Rôle de Ahmed' });
    await userEvent.click(
      Array.from(group.querySelectorAll('button')).find((b) => b.textContent === 'Médecin')!,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Le changement n');
  });
});
