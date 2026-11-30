import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExperimentForm } from './ExperimentForm';
import * as api from '../api';
import type { Experiment } from '../types';

vi.mock('../api', () => ({ createExperiment: vi.fn() }));
vi.mock('@/lib/dates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dates')>()),
  todayInTunis: () => '2026-12-03',
}));

const created: Experiment = {
  id: 'e9',
  habit: 'hydration',
  outcome: 'mood',
  startDate: '2026-12-04',
  periodDays: 7,
  washoutDays: 1,
  schedule: ['A', 'B', 'B', 'A'],
  status: 'active',
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.createExperiment).mockResolvedValue(created);
});

describe('<ExperimentForm />', () => {
  it('propose uniquement la liste fermée d’habitudes de vie (aucun médicament)', () => {
    render(<ExperimentForm onCreated={vi.fn()} />);
    const habits = screen.getAllByRole('radio', {
      name: /Routine de sommeil|Marche quotidienne|Respiration|Hydratation|Arrêt du tabac/,
    });
    expect(habits).toHaveLength(5);
    expect(screen.getAllByRole('radio')).toHaveLength(5 + 3); // 5 habitudes + 3 critères
    expect(screen.getByRole('radiogroup', { name: 'Habitude à tester' })).toBeInTheDocument();
  });

  it('valeurs par défaut : demain, 7 jours, 2 séries ; le résumé annonce 28 jours', () => {
    render(<ExperimentForm onCreated={vi.fn()} />);
    expect(screen.getByLabelText('Date de début')).toHaveValue('2026-12-04');
    expect(screen.getByLabelText('Durée de chaque période (en jours)')).toHaveValue('7');
    expect(screen.getByText(/4 périodes de 7 jours, soit 28 jours/)).toBeInTheDocument();
  });

  it('crée avec les choix de la personne', async () => {
    const onCreated = vi.fn();
    render(<ExperimentForm onCreated={onCreated} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Hydratation' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Humeur' }));
    await userEvent.selectOptions(screen.getByLabelText('Durée de chaque période (en jours)'), '5');
    await userEvent.selectOptions(screen.getByLabelText(/Nombre de séries/), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Créer la mini-expérience' }));
    expect(api.createExperiment).toHaveBeenCalledWith({
      habit: 'hydration',
      outcome: 'mood',
      start: '2026-12-04',
      periodDays: 5,
      blocks: 3,
    });
    expect(onCreated).toHaveBeenCalledWith(created);
  });

  it('la note « parlez-en à votre médecin » n’apparaît que pour l’arrêt du tabac ou de la chicha', async () => {
    render(<ExperimentForm onCreated={vi.fn()} />);
    expect(screen.queryByText(/service d'aide à l'arrêt/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /Arrêt du tabac/ }));
    expect(screen.getByText(/service d'aide à l'arrêt/)).toBeInTheDocument();
  });

  it('refuse une date de début passée sans appeler la base', async () => {
    render(<ExperimentForm onCreated={vi.fn()} />);
    const date = screen.getByLabelText('Date de début');
    await userEvent.clear(date);
    await userEvent.type(date, '2026-12-01');
    await userEvent.click(screen.getByRole('button', { name: 'Créer la mini-expérience' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("à partir d'aujourd'hui");
    expect(api.createExperiment).not.toHaveBeenCalled();
  });

  it('erreur de la base : message générique, rien n’est créé', async () => {
    vi.mocked(api.createExperiment).mockRejectedValue(new Error('boom'));
    const onCreated = vi.fn();
    render(<ExperimentForm onCreated={onCreated} />);
    await userEvent.click(screen.getByRole('button', { name: 'Créer la mini-expérience' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
  });
});
