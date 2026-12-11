// Section prescriptions (#203) : la note « si prise oubliée » est lisible par le médecin et l'infirmier, modifiable par le seul médecin.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PrescriptionsSection } from './PrescriptionsSection';
import * as api from '../api';
import type { AsyncState } from '@/lib/useAsync';
import type { PrescriptionWithAuthor } from '../types';

const auth = vi.hoisted(() => ({ role: 'doctor' as 'doctor' | 'nurse' }));
vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { id: 'd1', role: auth.role } }),
}));
vi.mock('../api', () => ({
  createPrescription: vi.fn(),
  updatePrescription: vi.fn(),
  setPrescriptionActive: vi.fn(),
}));

const rx = (over: Partial<PrescriptionWithAuthor> = {}): PrescriptionWithAuthor => ({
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
  author: { first_name: 'Karim', last_name: 'T' },
  ...over,
});
const state = (list: PrescriptionWithAuthor[]): AsyncState<PrescriptionWithAuthor[]> => ({
  data: list,
  loading: false,
  error: null,
  reload: vi.fn(),
});
const show = (list: PrescriptionWithAuthor[]) =>
  render(<PrescriptionsSection patientId="p1" state={state(list)} fmtDate={(d) => d} />);

beforeEach(() => {
  vi.clearAllMocks();
  auth.role = 'doctor';
});

describe('<PrescriptionsSection /> — note « si prise oubliée »', () => {
  it('affiche la note telle quelle sous la prescription', () => {
    show([rx({ missed_dose_note: 'Ne pas doubler.\nAppeler le cabinet.' })]);
    expect(screen.getByText('Note si prise oubliée')).toBeInTheDocument();
    const note = screen.getByText(/Ne pas doubler\./);
    expect(note.textContent).toBe('Ne pas doubler.\nAppeler le cabinet.');
    expect(note).toHaveAttribute('dir', 'auto');
  });

  it('sans note : aucun bloc de note', () => {
    show([rx()]);
    expect(screen.queryByText('Note si prise oubliée')).not.toBeInTheDocument();
  });

  it('le médecin modifie la note : le formulaire est prérempli et l’enregistrement envoie la nouvelle note', async () => {
    vi.mocked(api.updatePrescription).mockResolvedValue(undefined);
    show([rx({ missed_dose_note: 'Ancienne consigne' })]);
    await userEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    const field = screen.getByLabelText(/Que faire si le patient oublie une prise/);
    expect(field).toHaveValue('Ancienne consigne');
    await userEvent.clear(field);
    await userEvent.type(field, 'Nouvelle consigne');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(api.updatePrescription).toHaveBeenCalledWith(
      'rx1',
      expect.objectContaining({ missed_dose_note: 'Nouvelle consigne' }),
    );
  });

  it('le médecin crée une prescription avec une note', async () => {
    vi.mocked(api.createPrescription).mockResolvedValue(undefined);
    show([]);
    await userEvent.click(screen.getByRole('button', { name: /Nouvelle prescription/ }));
    await userEvent.type(screen.getByLabelText('Médicament'), 'Exemplium');
    await userEvent.type(screen.getByLabelText('Dosage'), '1 cp');
    await userEvent.type(
      screen.getByLabelText(/Que faire si le patient oublie une prise/),
      'Appeler le cabinet.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(api.createPrescription).toHaveBeenCalledWith(
      'p1',
      'd1',
      expect.objectContaining({ missed_dose_note: 'Appeler le cabinet.' }),
    );
  });

  it('l’infirmier lit la note mais ne peut ni modifier ni créer', () => {
    auth.role = 'nurse';
    show([rx({ missed_dose_note: 'Consigne du médecin' })]);
    expect(screen.getByText('Consigne du médecin')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Que faire si le patient oublie une prise/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nouvelle prescription/ })).not.toBeInTheDocument();
  });
});
