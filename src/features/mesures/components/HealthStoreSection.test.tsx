import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HealthStoreSection } from './HealthStoreSection';
import * as api from '../api';
import type { HealthStoreAdapter } from '../health-store';
import type { MeasurementType } from '../types';

vi.mock('../api', () => ({
  getStoreConnection: vi.fn(),
  connectStore: vi.fn(),
  disconnectStore: vi.fn(),
  importMeasurements: vi.fn(),
}));

const types: MeasurementType[] = [
  { code: 'heart_rate', valueCount: 1, units: ['bpm'], label: null, custom: false },
  { code: 'blood_pressure', valueCount: 2, units: ['mmHg'], label: null, custom: false },
];
const connection = { id: 'd1', createdAt: '2026-11-30T10:00:00Z', lastSyncAt: '2026-11-30T11:00:00Z' };

function fakeAdapter(over: Partial<Record<keyof HealthStoreAdapter, unknown>> = {}) {
  return {
    source: 'health_connect',
    denialVisible: true,
    availability: vi.fn().mockResolvedValue('available'),
    requestAccess: vi.fn().mockResolvedValue(['heart_rate']),
    grantedTypes: vi.fn().mockResolvedValue(['heart_rate']),
    readSince: vi
      .fn()
      .mockResolvedValue([
        { type: 'heart_rate', id: 'r1', value1: 70, unit: 'bpm', time: '2026-11-01T08:00:00Z' },
      ]),
    revoke: vi.fn().mockResolvedValue(undefined),
    openSettings: vi.fn().mockResolvedValue(undefined),
    ...over,
  } as unknown as HealthStoreAdapter & Record<string, ReturnType<typeof vi.fn>>;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.getStoreConnection).mockResolvedValue(null);
  vi.mocked(api.connectStore).mockResolvedValue(undefined);
  vi.mocked(api.disconnectStore).mockResolvedValue(undefined);
  vi.mocked(api.importMeasurements).mockImplementation(async (_s, rows) => rows.length);
});

describe('<HealthStoreSection />', () => {
  it('plateforme sans magasin (web, Android avant 14) : rien ne s’affiche', async () => {
    const adapter = fakeAdapter({ availability: vi.fn().mockResolvedValue('unsupported') });
    const { container } = render(<HealthStoreSection types={types} onImported={vi.fn()} adapter={adapter} />);
    await waitFor(() => expect(adapter.availability).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    expect(api.getStoreConnection).not.toHaveBeenCalled();
  });

  it('écran d’information AVANT la demande de permission ; aucun type coché par défaut', async () => {
    const adapter = fakeAdapter();
    render(<HealthStoreSection types={types} onImported={vi.fn()} adapter={adapter} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Connecter Health Connect' }));
    expect(screen.getByText(/Jamais vos proches/)).toBeInTheDocument();
    expect(screen.getByText(/Jamais en arrière-plan/)).toBeInTheDocument();
    expect(screen.getByText(/ni un dispositif médical ni un service d'urgence/)).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox').every((c) => !(c as HTMLInputElement).checked)).toBe(true);
    expect(screen.getByRole('button', { name: "J'accepte et je continue" })).toBeDisabled();
    expect(adapter.requestAccess).not.toHaveBeenCalled();
    expect(adapter.readSince).not.toHaveBeenCalled();
  });

  it('refus de la permission : aucun consentement enregistré, rien n’est lu', async () => {
    const adapter = fakeAdapter({ requestAccess: vi.fn().mockResolvedValue([]) });
    render(<HealthStoreSection types={types} onImported={vi.fn()} adapter={adapter} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Connecter Health Connect' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Fréquence cardiaque' }));
    await userEvent.click(screen.getByRole('button', { name: "J'accepte et je continue" }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/accès a été refusé/);
    expect(adapter.requestAccess).toHaveBeenCalledWith(['heart_rate']);
    expect(api.connectStore).not.toHaveBeenCalled();
    expect(adapter.readSince).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Gérer les autorisations' })).toBeInTheDocument();
  });

  it('accord : consentement enregistré, puis première synchronisation', async () => {
    const onImported = vi.fn();
    const adapter = fakeAdapter();
    vi.mocked(api.getStoreConnection).mockResolvedValueOnce(null).mockResolvedValue(connection);
    render(<HealthStoreSection types={types} onImported={onImported} adapter={adapter} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Connecter Health Connect' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Fréquence cardiaque' }));
    await userEvent.click(screen.getByRole('button', { name: "J'accepte et je continue" }));
    expect(await screen.findByRole('status')).toHaveTextContent('Nouvelles mesures ajoutées : 1.');
    expect(api.connectStore).toHaveBeenCalledWith('health_connect', 'Health Connect');
    expect(api.importMeasurements).toHaveBeenCalledWith('health_connect', [
      expect.objectContaining({ kind: 'heart_rate', source_ref: 'r1' }),
    ]);
    expect(onImported).toHaveBeenCalled();
  });

  it('déjà connecté : synchronisation à l’ouverture, puis sur demande', async () => {
    vi.mocked(api.getStoreConnection).mockResolvedValue(connection);
    vi.mocked(api.importMeasurements).mockResolvedValue(0);
    const adapter = fakeAdapter();
    render(<HealthStoreSection types={types} onImported={vi.fn()} adapter={adapter} />);
    expect(await screen.findByRole('status')).toHaveTextContent('Aucune nouvelle mesure.');
    expect(adapter.readSince).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Dernière synchronisation/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Synchroniser maintenant' }));
    await waitFor(() => expect(adapter.readSince).toHaveBeenCalledTimes(2));
  });

  it('arrêt : confirmation explicite, consentement retiré, autorisations rendues', async () => {
    vi.mocked(api.getStoreConnection).mockResolvedValue(connection);
    const adapter = fakeAdapter();
    render(<HealthStoreSection types={types} onImported={vi.fn()} adapter={adapter} />);
    await userEvent.click(await screen.findByRole('button', { name: "Arrêter l'import" }));
    expect(api.disconnectStore).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(/déjà copiées restent/);
    vi.mocked(api.getStoreConnection).mockResolvedValue(null);
    const all = screen.getAllByRole('button', { name: "Arrêter l'import" });
    const confirm = all[all.length - 1];
    await userEvent.click(confirm);
    await waitFor(() => expect(api.disconnectStore).toHaveBeenCalledWith('health_connect'));
    expect(adapter.revoke).toHaveBeenCalled();
    expect(await screen.findByText("L'import depuis Health Connect est arrêté.")).toBeInTheDocument();
  });
});
