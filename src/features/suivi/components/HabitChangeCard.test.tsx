// Carte « Vos 5 derniers jours » (#166) : signaux, explication, silence, règle hebdomadaire, interrupteur.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HabitChangeCard } from './HabitChangeCard';
import * as api from '../api';
import { setHabitEnabled, writeLastShown, readLastShown } from '../habitPrefs';
import type { HabitRow } from '../habit';

vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { id: 'p1', role: 'patient' } }),
}));
vi.mock('../api', () => ({ fetchHabitChanges: vi.fn() }));
vi.mock('@/lib/dates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dates')>()),
  todayInTunis: () => '2026-11-30',
}));

const row = (over: Partial<HabitRow> = {}): HabitRow => ({
  variable: 'pain',
  direction: 'higher',
  score: 3.1,
  recent_median: 6,
  reference_median: 3,
  recent_days: 5,
  reference_days: 20,
  is_signal: true,
  ...over,
});

beforeEach(() => {
  localStorage.clear();
  vi.mocked(api.fetchHabitChanges).mockReset();
});

describe('<HabitChangeCard />', () => {
  it('affiche les variables en cause avec leur sens, sans interprétation médicale', async () => {
    vi.mocked(api.fetchHabitChanges).mockResolvedValue([
      row(),
      row({ variable: 'adherence', direction: 'lower', recent_median: 0.5, reference_median: 1 }),
    ]);
    render(<HabitChangeCard />);
    const card = await screen.findByRole('region', { name: 'Vos 5 derniers jours' });
    expect(within(card).getByText('Douleur : au-dessus de votre habitude')).toBeInTheDocument();
    expect(
      within(card).getByText('Observance du traitement : en dessous de votre habitude'),
    ).toBeInTheDocument();
    expect(within(card).getByText('Calcul automatique')).toBeInTheDocument();
    expect(card).toHaveTextContent('pas un avis médical');
    expect(card).toHaveTextContent('votre médecin ou à votre infirmier');
    // aucun mot de diagnostic ni de risque
    expect(card.textContent).not.toMatch(/risque|poussée|diagnostic|danger|grave/i);
  });

  it('rien n’est affiché quand la fonction ne renvoie aucun signal (silence)', async () => {
    vi.mocked(api.fetchHabitChanges).mockResolvedValue([row({ is_signal: false })]);
    const { container } = render(<HabitChangeCard />);
    await vi.waitFor(() => expect(api.fetchHabitChanges).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('en cas d’erreur du calcul : rien n’est affiché, aucune alerte (fonction secondaire)', async () => {
    vi.mocked(api.fetchHabitChanges).mockRejectedValue(new Error('boom'));
    const { container } = render(<HabitChangeCard />);
    await vi.waitFor(() => expect(api.fetchHabitChanges).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('« Pourquoi je vois ça ? » explique les données, la méthode, les limites et les nombres', async () => {
    vi.mocked(api.fetchHabitChanges).mockResolvedValue([row()]);
    render(<HabitChangeCard />);
    const button = await screen.findByRole('button', { name: 'Pourquoi je vois ça ?' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const why = screen.getByRole('region', { name: 'Pourquoi je vois ça ?' });
    expect(why).toHaveTextContent('Données utilisées');
    expect(why).toHaveTextContent('aucun service d’intelligence artificielle'.replace('’', "'"));
    expect(why).toHaveTextContent("journal privé n'est jamais utilisé");
    expect(why).toHaveTextContent('Méthode');
    expect(why).toHaveTextContent('Au plus un message par semaine');
    expect(why).toHaveTextContent(
      "Douleur : médiane de 6 sur vos 5 derniers jours (5 jours renseignés), contre 3 d'habitude (20 jours renseignés)",
    );
  });

  it('l’observance est affichée en pourcentage', async () => {
    vi.mocked(api.fetchHabitChanges).mockResolvedValue([
      row({ variable: 'adherence', direction: 'lower', recent_median: 0.5, reference_median: 1 }),
    ]);
    render(<HabitChangeCard />);
    await userEvent.click(await screen.findByRole('button', { name: 'Pourquoi je vois ça ?' }));
    expect(screen.getByRole('region', { name: 'Pourquoi je vois ça ?' })).toHaveTextContent(
      'médiane de 50 % sur vos 5 derniers jours',
    );
  });

  it('interrupteur éteint : rien n’est affiché et le calcul n’est même pas demandé', async () => {
    setHabitEnabled('p1', false);
    const { container } = render(<HabitChangeCard />);
    expect(container).toBeEmptyDOMElement();
    expect(api.fetchHabitChanges).not.toHaveBeenCalled();
  });

  it('au plus un signal par semaine : montré aujourd’hui, mémorisé ; caché les jours suivants', async () => {
    vi.mocked(api.fetchHabitChanges).mockResolvedValue([row()]);
    const first = render(<HabitChangeCard />);
    await screen.findByRole('region', { name: 'Vos 5 derniers jours' });
    expect(readLastShown('p1')).toBe('2026-11-30');
    first.unmount();
    // même jour : toujours visible
    render(<HabitChangeCard />);
    expect(await screen.findByRole('region', { name: 'Vos 5 derniers jours' })).toBeInTheDocument();
  });

  it('montré il y a 3 jours : caché ; il y a 7 jours : de nouveau visible', async () => {
    vi.mocked(api.fetchHabitChanges).mockResolvedValue([row()]);
    writeLastShown('p1', '2026-11-27');
    const hidden = render(<HabitChangeCard />);
    await vi.waitFor(() => expect(api.fetchHabitChanges).toHaveBeenCalled());
    expect(hidden.container).toBeEmptyDOMElement();
    expect(readLastShown('p1')).toBe('2026-11-27'); // un signal caché ne remet pas le compteur à zéro
    hidden.unmount();

    writeLastShown('p1', '2026-11-23');
    render(<HabitChangeCard />);
    expect(await screen.findByRole('region', { name: 'Vos 5 derniers jours' })).toBeInTheDocument();
    expect(readLastShown('p1')).toBe('2026-11-30');
  });
});
