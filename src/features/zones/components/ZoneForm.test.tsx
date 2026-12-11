// Définition ou proposition d'une zone (#118) : rayon du contrat, position refusée, aucune coordonnée journalisée.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ZoneForm } from './ZoneForm';
import * as api from '../api';
import * as position from '../position';

vi.mock('../api', () => ({ createZone: vi.fn() }));
vi.mock('../position', () => ({ getCurrentPosition: vi.fn() }));
// La vraie carte (Leaflet) ne s'affiche pas dans jsdom : un bouton simule un toucher sur la carte.
vi.mock('./ZoneMapPicker', () => ({
  default: ({ radiusM, onPick }: { radiusM: number; onPick: (p: { lat: number; lng: number }) => void }) => (
    <button type="button" onClick={() => onPick({ lat: 36.12345678, lng: 10.87654321 })}>
      carte (rayon {radiusM})
    </button>
  ),
}));

const fill = async (name: string, radius: string) => {
  await userEvent.type(screen.getByLabelText('Nom de la zone'), name);
  const r = screen.getByLabelText('Rayon (en mètres)');
  await userEvent.clear(r);
  await userEvent.type(r, radius);
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(position.getCurrentPosition).mockResolvedValue({ lat: 36.8, lng: 10.18, accuracy: 10 });
  vi.mocked(api.createZone).mockResolvedValue('ok');
});

describe('<ZoneForm />', () => {
  it('crée une zone active pour soi avec la position trouvée', async () => {
    const done = vi.fn();
    render(<ZoneForm patientId="p1" mode="own" onDone={done} />);
    await fill('Domicile', '300');
    await userEvent.click(screen.getByRole('button', { name: 'Utiliser ma position actuelle' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Position trouvée');
    await userEvent.click(screen.getByRole('button', { name: 'Créer la zone' }));
    expect(api.createZone).toHaveBeenCalledWith({
      patientId: 'p1',
      name: 'Domicile',
      lat: 36.8,
      lng: 10.18,
      radiusM: 300,
      status: 'active',
    });
    expect(done).toHaveBeenCalled();
  });

  it('propose (statut « proposed ») pour une autre personne', async () => {
    render(<ZoneForm patientId="p2" mode="propose" onDone={vi.fn()} />);
    await fill('Parc', '200');
    await userEvent.click(screen.getByRole('button', { name: 'Utiliser ma position actuelle' }));
    await screen.findByRole('status');
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer la proposition' }));
    expect(api.createZone).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: 'p2', status: 'proposed' }),
    );
  });

  it.each(['99', '10001'])('refuse un rayon hors contrat (%s m) sans appeler la base', async (r) => {
    render(<ZoneForm patientId="p1" mode="own" onDone={vi.fn()} />);
    await fill('Domicile', r);
    await userEvent.click(screen.getByRole('button', { name: 'Utiliser ma position actuelle' }));
    await screen.findByRole('status');
    await userEvent.click(screen.getByRole('button', { name: 'Créer la zone' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('entre 100 et 10000 m');
    expect(api.createZone).not.toHaveBeenCalled();
  });

  it('sans position, rien n’est créé', async () => {
    render(<ZoneForm patientId="p1" mode="own" onDone={vi.fn()} />);
    await fill('Domicile', '200');
    await userEvent.click(screen.getByRole('button', { name: 'Créer la zone' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Utilisez votre position actuelle ou choisissez un point sur la carte',
    );
    expect(api.createZone).not.toHaveBeenCalled();
  });

  it('position refusée : message clair et aucune zone créée', async () => {
    vi.mocked(position.getCurrentPosition).mockRejectedValue('denied');
    render(<ZoneForm patientId="p1" mode="own" onDone={vi.fn()} />);
    await fill('Domicile', '200');
    await userEvent.click(screen.getByRole('button', { name: 'Utiliser ma position actuelle' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('La position est refusée');
    await userEvent.click(screen.getByRole('button', { name: 'Créer la zone' }));
    expect(api.createZone).not.toHaveBeenCalled();
  });

  it('au-delà de 20 zones actives : message dédié', async () => {
    vi.mocked(api.createZone).mockResolvedValue('too_many_active');
    render(<ZoneForm patientId="p1" mode="own" onDone={vi.fn()} />);
    await fill('Domicile', '200');
    await userEvent.click(screen.getByRole('button', { name: 'Utiliser ma position actuelle' }));
    await screen.findByRole('status');
    await userEvent.click(screen.getByRole('button', { name: 'Créer la zone' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('20 zones actives au plus');
  });

  it("n'écrit aucune coordonnée dans la console ni à l'écran", async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m));
    const { container } = render(<ZoneForm patientId="p1" mode="own" onDone={vi.fn()} />);
    await fill('Domicile', '200');
    await userEvent.click(screen.getByRole('button', { name: 'Utiliser ma position actuelle' }));
    await screen.findByRole('status');
    await userEvent.click(screen.getByRole('button', { name: 'Créer la zone' }));
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toMatch(/36\.8|10\.18/);
    expect(container.textContent).not.toMatch(/36\.8|10\.18/);
  });

  it('point choisi sur la carte : zone créée à cet endroit (arrondi), sans position actuelle', async () => {
    const done = vi.fn();
    render(<ZoneForm patientId="p1" mode="own" onDone={done} />);
    await fill('Domicile', '300');
    const toggle = screen.getByRole('button', { name: 'Choisir sur une carte' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Masquer la carte' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/OpenStreetMap/)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'carte (rayon 300)' }));
    expect(screen.getByRole('status')).toHaveTextContent('Point choisi sur la carte');
    await userEvent.click(screen.getByRole('button', { name: 'Créer la zone' }));
    expect(position.getCurrentPosition).not.toHaveBeenCalled();
    expect(api.createZone).toHaveBeenCalledWith({
      patientId: 'p1',
      name: 'Domicile',
      lat: 36.123457,
      lng: 10.876543,
      radiusM: 300,
      status: 'active',
    });
    expect(done).toHaveBeenCalled();
  });

  it('proposition par un soignant : le point de la carte remplace sa propre position', async () => {
    render(<ZoneForm patientId="p2" mode="propose" onDone={vi.fn()} />);
    await fill('Domicile du patient', '200');
    await userEvent.click(screen.getByRole('button', { name: 'Utiliser ma position actuelle' }));
    await screen.findByText(/Position trouvée/);
    await userEvent.click(screen.getByRole('button', { name: 'Choisir sur une carte' }));
    await userEvent.click(await screen.findByRole('button', { name: 'carte (rayon 200)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer la proposition' }));
    expect(api.createZone).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: 'p2', lat: 36.123457, lng: 10.876543, status: 'proposed' }),
    );
  });

  it('la carte reste fermée tant que la personne ne la demande pas', () => {
    render(<ZoneForm patientId="p1" mode="own" onDone={vi.fn()} />);
    expect(screen.queryByText(/OpenStreetMap/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /carte \(rayon/ })).not.toBeInTheDocument();
  });
});
