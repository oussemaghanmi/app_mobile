// Détail d'une mini-expérience (#175) : calendrier, consigne du jour, résultat avec son incertitude, arrêt et suppression.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ExperimentDetail from './ExperimentDetail';
import * as api from '../api';
import type { Experiment, ExperimentResult } from '../types';

vi.mock('../api', () => ({
  getExperiment: vi.fn(),
  experimentResult: vi.fn(),
  setExperimentStatus: vi.fn(),
  deleteExperiment: vi.fn(),
}));
let today = '2026-12-03';
vi.mock('@/lib/dates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dates')>()),
  todayInTunis: () => today,
}));

const exp: Experiment = {
  id: 'e1',
  habit: 'daily_walk',
  outcome: 'pain',
  startDate: '2026-12-01',
  periodDays: 7,
  washoutDays: 1,
  schedule: ['A', 'B', 'B', 'A'],
  status: 'active',
};
const result = (o: Partial<ExperimentResult>): ExperimentResult => ({
  nWith: 12,
  nWithout: 11,
  meanWith: 2.5,
  meanWithout: 5.25,
  probBetter: 0.963,
  autocorrelation: 0.3,
  verdict: 'likely_better',
  ...o,
});
const show = () =>
  render(
    <MemoryRouter initialEntries={['/patient/experiments/e1']}>
      <Routes>
        <Route path="/patient/experiments/:id" element={<ExperimentDetail />} />
        <Route path="/patient/experiments" element={<p>liste</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.resetAllMocks();
  today = '2026-12-03';
  vi.mocked(api.getExperiment).mockResolvedValue(exp);
  vi.mocked(api.experimentResult).mockResolvedValue(result({}));
  vi.mocked(api.setExperimentStatus).mockResolvedValue(undefined);
  vi.mocked(api.deleteExperiment).mockResolvedValue(undefined);
});

describe('<ExperimentDetail /> : calendrier et consigne du jour', () => {
  it('titre, rappel permanent, calendrier avec / sans et consigne du jour', async () => {
    show();
    expect(await screen.findByRole('heading', { level: 1, name: 'Marche quotidienne' })).toBeInTheDocument();
    expect(
      screen.getByText(/Il ne s'agit pas d'un avis médical ; parlez de tout changement à votre médecin\./),
    ).toBeInTheDocument();
    expect(screen.getByText("Aujourd'hui : avec l'habitude")).toBeInTheDocument();
    const periods = screen.getAllByRole('listitem').filter((li) => /Période \d/.test(li.textContent ?? ''));
    expect(periods).toHaveLength(4);
    expect(within(periods[0]!).getByText(/Avec l'habitude/)).toBeInTheDocument();
    expect(within(periods[1]!).getByText(/Sans l'habitude/)).toBeInTheDocument();
  });

  it('jour de transition : la consigne dit qu’il n’est pas compté', async () => {
    today = '2026-12-08';
    show();
    expect(await screen.findByText("Aujourd'hui : sans l'habitude")).toBeInTheDocument();
    expect(screen.getByText(/il n'est pas compté dans le résultat/)).toBeInTheDocument();
  });

  it('avant le début : date de début, et le résultat n’est pas demandé', async () => {
    today = '2026-11-29';
    show();
    expect(await screen.findByText(/L'expérience commence le/)).toBeInTheDocument();
    expect(api.experimentResult).not.toHaveBeenCalled();
  });

  it('après la fin : « Terminer l’expérience » existe ; il marque l’expérience terminée', async () => {
    today = '2026-12-30';
    show();
    expect(await screen.findByText("La période de l'expérience est terminée.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: "Terminer l'expérience" }));
    expect(api.setExperimentStatus).toHaveBeenCalledWith('e1', 'completed');
  });

  it('pendant l’expérience : « Arrêter » demande confirmation, annuler ne change rien', async () => {
    show();
    await userEvent.click(await screen.findByRole('button', { name: "Arrêter l'expérience" }));
    const dialog = screen.getByRole('alertdialog', { name: 'Arrêter cette mini-expérience ?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(api.setExperimentStatus).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: "Arrêter l'expérience" }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: "Arrêter l'expérience" }),
    );
    expect(api.setExperimentStatus).toHaveBeenCalledWith('e1', 'stopped');
  });

  it('supprimer : confirmation, puis retour à la liste', async () => {
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer' }));
    expect(api.deleteExperiment).not.toHaveBeenCalled();
    await userEvent.click(
      within(screen.getByRole('alertdialog', { name: 'Supprimer cette mini-expérience ?' })).getByRole(
        'button',
        { name: 'Supprimer' },
      ),
    );
    expect(api.deleteExperiment).toHaveBeenCalledWith('e1');
    expect(await screen.findByText('liste')).toBeInTheDocument();
  });

  it('expérience introuvable : message clair, pas de plantage', async () => {
    vi.mocked(api.getExperiment).mockResolvedValue(null);
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger');
  });
});

describe('<ExperimentDetail /> : résultat', () => {
  it('« probablement meilleures » avec la probabilité en pourcentage et son incertitude, étiquette de calcul automatique', async () => {
    show();
    const card = await screen.findByRole('region', { name: 'Résultat' });
    expect(
      within(card).getByText("Les périodes avec l'habitude ont probablement été meilleures."),
    ).toBeInTheDocument();
    expect(card).toHaveTextContent('96,3 %');
    expect(card).toHaveTextContent('estimation statistique, donc incertaine');
    expect(within(card).getByText('Calcul automatique')).toBeInTheDocument();
    expect(card).toHaveTextContent(
      "Douleur : moyenne de 2,5 avec l'habitude (12 jours), 5,25 sans (11 jours)",
    );
  });

  it('une estimation n’est jamais affichée comme 100 % ni 0 % : « plus de 99 % », « moins de 1 % »', async () => {
    vi.mocked(api.experimentResult).mockResolvedValue(result({ probBetter: 1 }));
    const first = show();
    expect(await screen.findByText(/plus de 99 %/)).toBeInTheDocument();
    first.unmount();
    vi.mocked(api.experimentResult).mockResolvedValue(
      result({ verdict: 'likely_worse', probBetter: 0.0004 }),
    );
    show();
    expect(await screen.findByText(/moins de 1 %/)).toBeInTheDocument();
  });

  it('« peu de différence » est dit honnêtement', async () => {
    vi.mocked(api.experimentResult).mockResolvedValue(
      result({ verdict: 'little_difference', probBetter: 0.63 }),
    );
    show();
    expect(
      await screen.findByText("Peu de différence entre les périodes avec et sans l'habitude."),
    ).toBeInTheDocument();
  });

  it('« probablement moins bonnes »', async () => {
    vi.mocked(api.experimentResult).mockResolvedValue(result({ verdict: 'likely_worse', probBetter: 0.01 }));
    show();
    expect(
      await screen.findByText("Les périodes avec l'habitude ont probablement été moins bonnes."),
    ).toBeInTheDocument();
  });

  it('pas assez de saisies : aucune probabilité n’est affichée, les nombres de jours le sont', async () => {
    vi.mocked(api.experimentResult).mockResolvedValue(
      result({
        verdict: 'insufficient',
        nWith: 3,
        nWithout: 2,
        probBetter: null,
        meanWith: 2,
        meanWithout: 4,
      }),
    );
    show();
    const card = await screen.findByRole('region', { name: 'Résultat' });
    expect(card).toHaveTextContent('Vous en avez 3 avec et 2 sans');
    expect(card).not.toHaveTextContent('Probabilité estimée');
    expect(card).not.toHaveTextContent('moyenne de');
  });

  it('aucun mot de diagnostic, de risque ou de traitement dans le résultat', async () => {
    show();
    const card = await screen.findByRole('region', { name: 'Résultat' });
    expect(card.textContent).not.toMatch(/risque|poussée|diagnostic|traitez|guéri/i);
  });

  it('« Pourquoi je vois ça ? » : données, méthode (dont le sens de « meilleur »), limites', async () => {
    show();
    const button = await screen.findByRole('button', { name: 'Pourquoi je vois ça ?' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    const why = screen.getByRole('region', { name: 'Pourquoi je vois ça ?' });
    expect(why).toHaveTextContent('Données utilisées');
    expect(why).toHaveTextContent("journal privé n'est jamais utilisé");
    expect(why).toHaveTextContent("plus bas pour la douleur et les selles, plus haut pour l'humeur");
    expect(why).toHaveTextContent('une expérience courte donne souvent « peu de différence »');
  });
});
