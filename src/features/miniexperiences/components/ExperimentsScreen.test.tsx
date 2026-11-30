import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ExperimentsScreen from './ExperimentsScreen';
import * as api from '../api';
import type { Experiment } from '../types';

vi.mock('../api', () => ({ listExperiments: vi.fn(), createExperiment: vi.fn() }));
vi.mock('@/lib/dates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dates')>()),
  todayInTunis: () => '2026-12-03',
}));

const exp = (o: Partial<Experiment>): Experiment => ({
  id: 'e1',
  habit: 'daily_walk',
  outcome: 'pain',
  startDate: '2026-12-01',
  periodDays: 7,
  washoutDays: 1,
  schedule: ['A', 'B'],
  status: 'active',
  ...o,
});
const show = () => render(<ExperimentsScreen />, { wrapper: MemoryRouter });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listExperiments).mockResolvedValue([]);
});

describe('<ExperimentsScreen />', () => {
  it('toujours le rappel « pas un avis médical » et l’explication du principe', async () => {
    show();
    expect(await screen.findByText('Aucune mini-expérience pour le moment.')).toBeInTheDocument();
    expect(
      screen.getByText(/Il ne s'agit pas d'un avis médical ; parlez de tout changement à votre médecin\./),
    ).toBeInTheDocument();
    expect(screen.getByText(/Jamais de médicament, jamais de changement de traitement/)).toBeInTheDocument();
  });

  it('liste les expériences avec leur habitude, leur critère et leur statut, en liens vers le détail', async () => {
    vi.mocked(api.listExperiments).mockResolvedValue([
      exp({}),
      exp({ id: 'e2', habit: 'breathing', outcome: 'mood', status: 'completed' }),
    ]);
    show();
    const link = await screen.findByRole('link', { name: /Marche quotidienne/ });
    expect(link).toHaveAttribute('href', '/patient/experiments/e1');
    expect(link).toHaveTextContent('Douleur');
    expect(link).toHaveTextContent('En cours');
    expect(screen.getByRole('link', { name: /Respiration/ })).toHaveTextContent('Terminée');
  });

  it('« Nouvelle mini-expérience » ouvre le formulaire', async () => {
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Nouvelle mini-expérience' }));
    expect(screen.getByRole('radiogroup', { name: 'Habitude à tester' })).toBeInTheDocument();
  });
});
