// Écran Médicaments (#203) : sous « Traitement », chaque carte montre la note du médecin telle quelle, ou renvoie vers lui.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import MedicationsScreen from './MedicationsScreen';
import type { AsyncState } from '@/lib/useAsync';
import type { Prescription } from '../types';

const ok = <T,>(data: T): AsyncState<T> => ({ data, loading: false, error: null, reload: vi.fn() });
const rx = (over: Partial<Prescription>): Prescription => ({
  id: 'rx1',
  patient_id: 'p1',
  prescribed_by: 'd1',
  medication: 'Exemplium',
  dosage: '1 cp',
  times_of_day: ['08:00:00'],
  start_date: '2026-12-01',
  end_date: null,
  active: true,
  created_at: '2026-12-01T08:00:00Z',
  missed_dose_note: null,
  glossary_id: null,
  ...over,
});
let prescriptions: Prescription[] = [];
vi.mock('@/components/PatientLayout', () => ({ usePatientContext: () => ({ intakesReady: true }) }));
vi.mock('../hooks', () => ({
  useMedications: () => ({
    prescriptions: ok(prescriptions),
    today: ok([]),
    history: ok([]),
    adherence: ok(80),
    markTaken: vi.fn(),
  }),
}));

const openTreatment = async () => {
  render(
    <MemoryRouter>
      <MedicationsScreen />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole('tab', { name: 'Mon traitement' }));
};

describe('<MedicationsScreen /> — onglet Traitement', () => {
  it('chaque médicament montre la note de son médecin, exactement comme écrite', async () => {
    prescriptions = [
      rx({ missed_dose_note: 'Ne pas doubler.\nAppeler le cabinet.' }),
      rx({ id: 'rx2', medication: 'Demoxal', missed_dose_note: null }),
    ];
    await openTreatment();
    const first = screen.getByRole('heading', { name: 'Exemplium' }).closest('li')!;
    const note = within(first).getByText(/Ne pas doubler\./);
    expect(note.textContent).toBe('Ne pas doubler.\nAppeler le cabinet.');
    expect(within(first).getByText('Note de votre médecin')).toBeInTheDocument();
  });

  it('sans note : « Votre médecin n’a pas laissé de consigne… », aucune consigne inventée', async () => {
    prescriptions = [rx({ missed_dose_note: null })];
    await openTreatment();
    const card = screen.getByRole('heading', { name: 'Exemplium' }).closest('li')!;
    expect(
      within(card).getByText(
        "Votre médecin n'a pas laissé de consigne pour ce médicament. Demandez-lui avant de décider quoi que ce soit.",
      ),
    ).toBeInTheDocument();
  });
});
