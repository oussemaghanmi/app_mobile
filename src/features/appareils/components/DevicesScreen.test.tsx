import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { AsyncState } from '@/lib/useAsync';
import type { RegisteredDevice } from '../api';

const ok = <T,>(data: T): AsyncState<T> => ({ data, loading: false, error: null, reload: vi.fn() });
let counts: AsyncState<Record<string, number>>;
let devices: AsyncState<RegisteredDevice[]>;
const { deleteImported, deleteDevice } = vi.hoisted(() => ({
  deleteImported: vi.fn(),
  deleteDevice: vi.fn(),
}));
vi.mock('../hooks', () => ({ useImportedCounts: () => counts, useDevices: () => devices }));
vi.mock('@/features/mesures/api', () => ({ deleteImported }));
vi.mock('../api', () => ({ deleteDevice }));
vi.mock('@/features/mesures/components/HealthImportSection', () => ({
  HealthImportSection: () => <section aria-label="Import Health Connect">import</section>,
}));
vi.mock('@/features/mesures/healthStore', () => ({ currentHealthStore: () => null }));

import DevicesScreen from './DevicesScreen';

const device = (over: Partial<RegisteredDevice> = {}): RegisteredDevice => ({
  id: 'd1',
  displayName: 'Tensiomètre du salon',
  connection: 'manual',
  lastSyncAt: null,
  ...over,
});
const renderScreen = (props: { supported?: boolean; platform?: string } = {}) =>
  render(
    <MemoryRouter>
      <DevicesScreen {...props} />
    </MemoryRouter>,
  );

beforeEach(() => {
  deleteImported.mockReset().mockResolvedValue(undefined);
  deleteDevice.mockReset().mockResolvedValue(undefined);
  counts = ok({ health_connect: 12, health_kit: 0, ble: 0, screen_scan: 0, file_import: 0, cloud_vendor: 0 });
  devices = ok([device()]);
});

describe('<DevicesScreen />', () => {
  it('web : « Disponible dans l’application Android », aucune erreur, pas d’import', () => {
    renderScreen({ supported: false, platform: 'web' });
    expect(screen.getByText(/Disponible dans l'application Android ou iPhone/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Import Health Connect')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('plateforme sans magasin de santé (ni web, ni Android, ni iPhone) : non disponible, sans promesse inventée', () => {
    renderScreen({ supported: false, platform: 'electron' });
    expect(screen.getByText(/pas encore disponible sur cet appareil/)).toBeInTheDocument();
    expect(screen.queryByText(/application Android ou iPhone/)).toBeNull();
  });

  it('Android : la configuration de l’import est affichée', () => {
    renderScreen({ supported: true, platform: 'android' });
    expect(screen.getByLabelText('Import Health Connect')).toBeInTheDocument();
  });

  it('mesures importées : seules les sources à plus de zéro, jamais « saisie manuelle »', () => {
    renderScreen();
    const list = screen.getByRole('region', { name: 'Mesures importées' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(list).toHaveTextContent('Health Connect : 12 mesure(s)');
    expect(list).not.toHaveTextContent('saisie manuelle');
    expect(list).toHaveTextContent('jamais supprimées depuis cet écran');
  });

  it('aucune mesure importée : message', () => {
    counts = ok({ health_connect: 0, ble: 0 });
    renderScreen();
    expect(screen.getByText('Aucune mesure importée.')).toBeInTheDocument();
  });

  it('suppression des mesures importées : confirmation d’abord, puis appel pour CETTE source, puis rechargement', async () => {
    renderScreen();
    await userEvent.click(
      screen.getByRole('button', { name: 'Supprimer les mesures importées : Health Connect' }),
    );
    expect(deleteImported).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('supprimées définitivement');
    expect(dialog).toHaveTextContent('saisies à la main ne sont pas touchées');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }));
    expect(deleteImported).toHaveBeenCalledWith('health_connect');
    await waitFor(() => expect(counts.reload).toHaveBeenCalled());
  });

  it('suppression annulée : rien n’est supprimé', async () => {
    renderScreen();
    await userEvent.click(
      screen.getByRole('button', { name: 'Supprimer les mesures importées : Health Connect' }),
    );
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Annuler' }),
    );
    expect(deleteImported).not.toHaveBeenCalled();
    expect(counts.reload).not.toHaveBeenCalled();
  });

  it('échec de la suppression : message d’erreur, aucun rechargement', async () => {
    deleteImported.mockRejectedValue(new Error('boom'));
    renderScreen();
    await userEvent.click(
      screen.getByRole('button', { name: 'Supprimer les mesures importées : Health Connect' }),
    );
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Supprimer' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Une erreur est survenue');
    expect(counts.reload).not.toHaveBeenCalled();
  });

  it('appareils enregistrés : nom, façon de relever, jamais synchronisé ; retrait confirmé, mesures conservées', async () => {
    devices = ok([
      device(),
      device({
        id: 'd2',
        displayName: 'Montre',
        connection: 'health_connect',
        lastSyncAt: '2026-11-29T10:00:00Z',
      }),
    ]);
    renderScreen();
    const section = screen.getByRole('region', { name: 'Appareils enregistrés' });
    expect(section).toHaveTextContent('Tensiomètre du salon');
    expect(section).toHaveTextContent('Saisie manuelle');
    expect(section).toHaveTextContent('Pas encore synchronisé');
    expect(section).toHaveTextContent('Health Connect');
    expect(section).toHaveTextContent('Dernière synchronisation');
    await userEvent.click(screen.getByRole('button', { name: "Retirer l'appareil Tensiomètre du salon" }));
    expect(deleteDevice).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Les mesures déjà enregistrées sont conservées');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Retirer' }));
    expect(deleteDevice).toHaveBeenCalledWith('d1');
    await waitFor(() => expect(devices.reload).toHaveBeenCalled());
  });

  it('aucun appareil : message ; lien pour en ajouter', () => {
    devices = ok([]);
    renderScreen();
    expect(screen.getByText('Aucun appareil enregistré.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ajouter un appareil' })).toHaveAttribute(
      'href',
      '/patient/devices/new',
    );
  });
});
