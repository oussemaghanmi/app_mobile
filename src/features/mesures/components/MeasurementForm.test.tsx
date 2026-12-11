import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MeasurementForm } from './MeasurementForm';
import * as api from '../api';
import type { MeasurementType } from '../types';

vi.mock('../api', () => ({ addMeasurement: vi.fn() }));
// « Maintenant » fixé pour la date par défaut et le refus du futur.
vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T12:00:30') });

const types: MeasurementType[] = [
  { code: 'heart_rate', valueCount: 1, units: ['bpm'], label: null, custom: false },
  { code: 'blood_pressure', valueCount: 2, units: ['mmHg'], label: null, custom: false },
  { code: 'blood_glucose', valueCount: 1, units: ['mg/dL', 'mmol/L'], label: null, custom: false },
  { code: 'custom_ab', valueCount: 1, units: ['u'], label: 'Mon capteur', custom: true },
];
const user = userEvent.setup({ advanceTimers: () => {} });
const show = (onSaved = vi.fn()) => {
  render(<MeasurementForm types={types} onSaved={onSaved} />);
  return onSaved;
};
const pick = (name: string) => user.click(screen.getByRole('radio', { name }));
const save = () => user.click(screen.getByRole('button', { name: 'Enregistrer' }));

beforeEach(() => {
  vi.mocked(api.addMeasurement).mockReset();
  vi.mocked(api.addMeasurement).mockResolvedValue(undefined);
});

describe('<MeasurementForm />', () => {
  it('propose les types de la base : standard traduits, personnalisé avec son libellé', () => {
    show();
    for (const name of ['Fréquence cardiaque', 'Tension artérielle', 'Glycémie', 'Mon capteur'])
      expect(screen.getByRole('radio', { name })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Type de mesure' })).toBeInTheDocument();
  });

  it('date et heure : par défaut maintenant, jamais après maintenant', () => {
    show();
    const when = screen.getByLabelText('Date et heure');
    expect(when).toHaveValue('2026-12-01T12:00');
    expect(when).toHaveAttribute('max', '2026-12-01T12:00');
  });

  it('fréquence cardiaque : une valeur, l’unité du type est affichée', async () => {
    const onSaved = show();
    await user.type(screen.getByLabelText('Valeur'), '72');
    expect(screen.getByText('bpm')).toBeInTheDocument();
    await save();
    expect(api.addMeasurement).toHaveBeenCalledWith({
      kind: 'heart_rate',
      value1: 72,
      value2: null,
      unit: 'bpm',
      measuredAt: new Date('2026-12-01T12:00').toISOString(),
    });
    expect(onSaved).toHaveBeenCalled();
    expect(await screen.findByRole('status')).toHaveTextContent('Mesure enregistrée.');
  });

  it('tension : systolique et diastolique, les deux obligatoires', async () => {
    show();
    await pick('Tension artérielle');
    await user.type(screen.getByLabelText('Systolique'), '120');
    await save();
    expect(api.addMeasurement).not.toHaveBeenCalled();
    expect(await screen.findByText('Ce champ est obligatoire.')).toBeInTheDocument();
    expect(screen.getByLabelText('Diastolique')).toHaveAttribute('aria-invalid', 'true');
    await user.type(screen.getByLabelText('Diastolique'), '80');
    await save();
    expect(api.addMeasurement).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'blood_pressure', value1: 120, value2: 80, unit: 'mmHg' }),
    );
  });

  it('glycémie : l’unité doit être choisie, puis envoyée telle quelle (aucune conversion)', async () => {
    show();
    await pick('Glycémie');
    await user.type(screen.getByLabelText('Valeur'), '5,6');
    await save();
    expect(api.addMeasurement).not.toHaveBeenCalled();
    expect(await screen.findByText("Choisissez l'unité.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Unité'), 'mmol/L');
    await save();
    expect(api.addMeasurement).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'blood_glucose', value1: 5.6, unit: 'mmol/L' }),
    );
  });

  it.each([
    ['', 'Ce champ est obligatoire.'],
    ['-4', 'Entrez un nombre'],
    ['abc', 'Entrez un nombre'],
    ['0', 'supérieure à zéro'],
  ])(
    'valeur « %s » refusée avec un message accessible (role=alert), sans appeler la base',
    async (typed, message) => {
      show();
      if (typed) await user.type(screen.getByLabelText('Valeur'), typed);
      await save();
      expect(api.addMeasurement).not.toHaveBeenCalled();
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(screen.getByLabelText('Valeur')).toHaveAttribute('aria-invalid', 'true');
    },
  );

  it('date future refusée', async () => {
    show();
    await user.type(screen.getByLabelText('Valeur'), '70');
    const when = screen.getByLabelText('Date et heure');
    await user.clear(when);
    await user.type(when, '2026-12-01T12:30');
    await save();
    expect(api.addMeasurement).not.toHaveBeenCalled();
    expect(await screen.findByText(/ne peuvent pas être dans le futur/)).toBeInTheDocument();
  });

  it('aucune mise en garde fondée sur la valeur : 300 est enregistré tel quel', async () => {
    show();
    await user.type(screen.getByLabelText('Valeur'), '300');
    await save();
    expect(api.addMeasurement).toHaveBeenCalledWith(expect.objectContaining({ value1: 300 }));
    expect(screen.queryByText(/normal|élevé|anormal|danger|grave/i)).not.toBeInTheDocument();
  });

  it('refus de la base : message générique, aucune confirmation', async () => {
    vi.mocked(api.addMeasurement).mockRejectedValue(new Error('unité non prévue'));
    const onSaved = show();
    await user.type(screen.getByLabelText('Valeur'), '70');
    await save();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('après un enregistrement, les champs de valeur sont vidés', async () => {
    show();
    await user.type(screen.getByLabelText('Valeur'), '72');
    await save();
    await screen.findByRole('status');
    expect(screen.getByLabelText('Valeur')).toHaveValue('');
  });
});
