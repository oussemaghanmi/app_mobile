// Tableau de bord soignant (#102) : lien Paramètres (cible ≥ 44 px), tri par urgence, filtres et recherche.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProDashboard from './ProDashboard';

const role = { value: 'doctor' };
vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { id: 'd1', role: role.value, first_name: 'Karim', last_name: 'Bouaziz' } }),
}));

const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
vi.mock('../hooks', () => ({
  usePanel: () => ({
    data: {
      patients: [
        { id: 'p1', first_name: 'Amina', last_name: 'Ben Ali' },
        { id: 'p2', first_name: 'Béchir', last_name: 'Trabelsi' },
        { id: 'p3', first_name: 'Chiraz', last_name: 'Mejri' },
      ],
      data: {
        symptoms: [
          { patient_id: 'p1', logged_at: ago(2), pain_level: 2, stools_per_day: 2 },
          { patient_id: 'p2', logged_at: ago(2), pain_level: 9, stools_per_day: 4 },
        ],
        moods: [],
        intakes: [],
        events: [{ id: 'e1', patient_id: 'p3', kind: 'zone_exit', created_at: ago(1) }],
        zones: [{ patient_id: 'p1', status: 'active' }],
        appointments: [],
        notes: [],
      },
    },
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));

const renderDashboard = () =>
  render(
    <MemoryRouter initialEntries={['/doctor']}>
      <Routes>
        <Route path="/doctor" element={<ProDashboard />} />
      </Routes>
    </MemoryRouter>,
  );

const listedNames = () =>
  within(screen.getByRole('heading', { name: 'Mes patients' }).parentElement!)
    .getAllByRole('listitem')
    .filter((li) => li.querySelector('a[href^="/doctor/patients/"]'))
    .map((li) => li.querySelector('.truncate')?.textContent);

describe('<ProDashboard />', () => {
  beforeEach(() => {
    role.value = 'doctor';
  });

  it('pointe vers les paramètres du soignant avec une cible de 44 px', () => {
    renderDashboard();
    const link = screen.getByRole('link', { name: 'Paramètres' });
    expect(link).toHaveAttribute('href', '/doctor/settings');
    expect(link).toHaveClass('min-h-11', 'min-w-11');
  });

  it('classe les patients par urgence : sortie de zone, douleur forte, puis stable', () => {
    renderDashboard();
    expect(listedNames()).toEqual(['Chiraz Mejri', 'Béchir Trabelsi', 'Amina Ben Ali']);
    expect(screen.getByText('Alertes en cours : 1 — voir les patients concernés')).toBeInTheDocument();
  });

  it('filtre (« Sans zone ») et recherche sans accents', () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: /^Sans zone/ }));
    expect(listedNames()).toEqual(['Chiraz Mejri', 'Béchir Trabelsi']);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Rechercher un patient' }), {
      target: { value: 'bechir' },
    });
    expect(listedNames()).toEqual(['Béchir Trabelsi']);
  });

  it("met la section Sécurité et zones en avant pour l'infirmier", () => {
    role.value = 'nurse';
    renderDashboard();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings.indexOf('Sécurité et zones')).toBeLessThan(headings.indexOf('Mes patients'));
    expect(screen.getByText(/Sortie de zone/, { selector: 'a span' })).toBeInTheDocument();
  });
});
