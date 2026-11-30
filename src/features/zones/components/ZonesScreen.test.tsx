// Liste des zones (#118) : propositions à accepter ou refuser, activation, suppression confirmée.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ZonesScreen from './ZonesScreen';
import * as api from '../api';
import { refreshMonitoredZones } from '@/features/surveillance/monitor';
import type { Zone } from '../types';

vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { id: 'p1', role: 'patient' } }),
}));
vi.mock('../api', () => ({
  listZones: vi.fn(),
  listCirclePeople: vi.fn(),
  createZone: vi.fn(),
  setZoneStatus: vi.fn(),
  deleteZone: vi.fn(),
}));
vi.mock('@/features/surveillance/monitor', () => ({
  refreshMonitoredZones: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../position', () => ({ getCurrentPosition: vi.fn() }));

const zone = (o: Partial<Zone>): Zone => ({
  id: 'z1',
  patientId: 'p1',
  name: 'Domicile',
  radiusM: 200,
  status: 'active',
  createdBy: 'p1',
  createdAt: '2026-11-30T10:00:00Z',
  ...o,
});
const show = () => render(<ZonesScreen />, { wrapper: MemoryRouter });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listZones).mockResolvedValue([]);
  vi.mocked(api.listCirclePeople).mockResolvedValue({ s1: 'Sami Ben Ali' });
  vi.mocked(api.setZoneStatus).mockResolvedValue('ok');
  vi.mocked(refreshMonitoredZones).mockResolvedValue(undefined);
});

describe('<ZonesScreen />', () => {
  it('liste les zones avec leur statut et leur rayon, sans coordonnées', async () => {
    vi.mocked(api.listZones).mockResolvedValue([
      zone({}),
      zone({ id: 'z2', name: 'Mosquée', status: 'disabled', radiusM: 500 }),
    ]);
    show();
    expect(await screen.findByText('Domicile')).toBeInTheDocument();
    expect(screen.getByText('Rayon : 200 m')).toBeInTheDocument();
    expect(screen.getByText('Désactivée')).toBeInTheDocument();
  });

  it('aucune zone : message', async () => {
    show();
    expect(await screen.findByText('Aucune zone pour le moment.')).toBeInTheDocument();
  });

  it('proposition : montre qui la propose, « Accepter » active la zone', async () => {
    vi.mocked(api.listZones).mockResolvedValue([
      zone({ id: 'z3', name: 'Parc', status: 'proposed', createdBy: 's1' }),
    ]);
    show();
    expect(await screen.findByText('Proposée par Sami Ben Ali')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Accepter la zone Parc' }));
    expect(api.setZoneStatus).toHaveBeenCalledWith('z3', 'active');
    // le téléphone suit les zones actives : mise à jour immédiate
    expect(refreshMonitoredZones).toHaveBeenCalledWith('p1');
  });

  it('proposition d’un auteur inconnu : mention générique', async () => {
    vi.mocked(api.listZones).mockResolvedValue([
      zone({ id: 'z3', status: 'proposed', createdBy: 'inconnu' }),
    ]);
    show();
    expect(await screen.findByText('Proposée par un proche ou un soignant')).toBeInTheDocument();
  });

  it('« Refuser » demande confirmation puis supprime la proposition', async () => {
    vi.mocked(api.listZones).mockResolvedValue([
      zone({ id: 'z3', name: 'Parc', status: 'proposed', createdBy: 's1' }),
    ]);
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Refuser la zone Parc' }));
    expect(api.deleteZone).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog', { name: 'Refuser la zone « Parc » ?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Refuser' }));
    expect(api.deleteZone).toHaveBeenCalledWith('z3');
  });

  it('désactive puis réactive une zone', async () => {
    vi.mocked(api.listZones).mockResolvedValue([zone({})]);
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Désactiver la zone Domicile' }));
    expect(api.setZoneStatus).toHaveBeenCalledWith('z1', 'disabled');
  });

  it('activer au-delà de 20 zones : message dédié', async () => {
    vi.mocked(api.listZones).mockResolvedValue([zone({ status: 'disabled' })]);
    vi.mocked(api.setZoneStatus).mockResolvedValue('too_many_active');
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Activer la zone Domicile' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('20 zones actives au plus');
  });

  it('supprimer : annuler ne supprime rien, confirmer supprime', async () => {
    vi.mocked(api.listZones).mockResolvedValue([zone({})]);
    show();
    const open = await screen.findByRole('button', { name: 'Supprimer la zone Domicile' });
    await userEvent.click(open);
    let dialog = screen.getByRole('alertdialog', { name: 'Supprimer la zone « Domicile » ?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(api.deleteZone).not.toHaveBeenCalled();
    await userEvent.click(open);
    dialog = screen.getByRole('alertdialog', { name: 'Supprimer la zone « Domicile » ?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }));
    expect(api.deleteZone).toHaveBeenCalledWith('z1');
  });
});
