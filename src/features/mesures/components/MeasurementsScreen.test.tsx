import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import MeasurementsScreen from './MeasurementsScreen';
import * as api from '../api';
import type { Measurement, MeasurementType } from '../types';

vi.mock('../api', () => ({
  listTypes: vi.fn(),
  listMeasurements: vi.fn(),
  addMeasurement: vi.fn(),
  deleteMeasurement: vi.fn(),
}));

const types: MeasurementType[] = [
  { code: 'heart_rate', valueCount: 1, units: ['bpm'], label: null, custom: false },
  { code: 'blood_pressure', valueCount: 2, units: ['mmHg'], label: null, custom: false },
  { code: 'blood_glucose', valueCount: 1, units: ['mg/dL', 'mmol/L'], label: null, custom: false },
  { code: 'custom_ab', valueCount: 1, units: ['u'], label: 'Mon capteur', custom: true },
];
const m = (o: Partial<Measurement>): Measurement => ({
  id: 'm1',
  kind: 'heart_rate',
  value1: 72,
  value2: null,
  unit: 'bpm',
  measuredAt: '2026-12-01T10:00:00Z',
  source: 'manual',
  ...o,
});
const show = () => render(<MeasurementsScreen />, { wrapper: MemoryRouter });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listTypes).mockResolvedValue(types);
  vi.mocked(api.listMeasurements).mockResolvedValue([]);
  vi.mocked(api.deleteMeasurement).mockResolvedValue(undefined);
});

describe('<MeasurementsScreen />', () => {
  it('rappel permanent : valeurs à montrer au médecin, aucune interprétation', async () => {
    show();
    expect(await screen.findByText('Aucune mesure pour le moment.')).toBeInTheDocument();
    expect(screen.getByText(/ne dit pas si elles sont normales ou non/)).toBeInTheDocument();
    expect(screen.getByText(/ne remplace pas l'avis de votre médecin/)).toBeInTheDocument();
  });

  it('propose d’ajouter un appareil (assistant)', async () => {
    show();
    expect(await screen.findByRole('link', { name: 'Ajouter un appareil' })).toHaveAttribute(
      'href',
      '/patient/devices/new',
    );
  });

  it('liste : type, valeur avec son unité TELLE QUE SAISIE, source ; tension en « 120/80 » ; type personnalisé par son libellé', async () => {
    vi.mocked(api.listMeasurements).mockResolvedValue([
      m({}),
      m({
        id: 'm2',
        kind: 'blood_pressure',
        value1: 120,
        value2: 80,
        unit: 'mmHg',
        source: 'health_connect',
      }),
      m({ id: 'm3', kind: 'blood_glucose', value1: 5.6, unit: 'mmol/L' }),
      m({ id: 'm4', kind: 'blood_glucose', value1: 100, unit: 'mg/dL' }),
      m({ id: 'm5', kind: 'custom_ab', value1: 3, unit: 'u' }),
    ]);
    show();
    const list = await screen.findByRole('list', { name: 'Mesures récentes' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    expect(items[0]).toHaveTextContent('Fréquence cardiaque');
    expect(items[0]).toHaveTextContent('72 bpm');
    expect(items[0]).toHaveTextContent('Source : saisie manuelle');
    expect(items[1]).toHaveTextContent('120/80 mmHg');
    expect(items[1]).toHaveTextContent('Source : Health Connect');
    expect(items[2]).toHaveTextContent('5,6 mmol/L');
    expect(items[3]).toHaveTextContent('100 mg/dL'); // jamais converties l'une en l'autre
    expect(items[4]).toHaveTextContent('Mon capteur');
  });

  it('aucune classe de couleur « gravité » ni mot d’interprétation dans la liste', async () => {
    vi.mocked(api.listMeasurements).mockResolvedValue([m({ value1: 250 }), m({ id: 'm2', value1: 20 })]);
    show();
    const list = await screen.findByRole('list', { name: 'Mesures récentes' });
    expect(list.innerHTML).not.toMatch(/terracotta|red-|amber-|orange-|yellow-|green-/);
    expect(list.textContent).not.toMatch(/normal|élevé|bas |anormal|danger|grave/i);
  });

  it('supprimer : annuler ne supprime rien, confirmer supprime puis recharge', async () => {
    vi.mocked(api.listMeasurements).mockResolvedValue([m({})]);
    show();
    const open = await screen.findByRole('button', { name: /Supprimer la mesure Fréquence cardiaque du/ });
    await userEvent.click(open);
    let dialog = screen.getByRole('alertdialog', { name: 'Supprimer cette mesure ?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(api.deleteMeasurement).not.toHaveBeenCalled();
    await userEvent.click(open);
    dialog = screen.getByRole('alertdialog', { name: 'Supprimer cette mesure ?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }));
    expect(api.deleteMeasurement).toHaveBeenCalledWith('m1');
    expect(api.listMeasurements).toHaveBeenCalledTimes(2);
  });

  it('échec de la suppression : message d’erreur accessible, la mesure reste', async () => {
    vi.mocked(api.listMeasurements).mockResolvedValue([m({})]);
    vi.mocked(api.deleteMeasurement).mockRejectedValue(new Error('boom'));
    show();
    await userEvent.click(await screen.findByRole('button', { name: /Supprimer la mesure/ }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('72 bpm')).toBeInTheDocument();
  });

  it('une mesure enregistrée recharge la liste', async () => {
    vi.mocked(api.addMeasurement).mockResolvedValue(undefined);
    show();
    await screen.findByText('Aucune mesure pour le moment.');
    await userEvent.type(screen.getByLabelText('Valeur'), '70');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByRole('status');
    expect(api.listMeasurements).toHaveBeenCalledTimes(2);
  });
});
