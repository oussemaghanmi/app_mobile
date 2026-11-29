// Prêt d'un appareil par le soignant (#137) : code QR à usage unique affiché avec le code lisible.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LendDeviceSection } from './LendDeviceSection';
import { createDeviceEnrollment } from '../api';

vi.mock('../api', () => ({ createDeviceEnrollment: vi.fn() }));
vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn(async (text: string) => `data:image/png;base64,${btoa(text)}`) },
}));
const create = vi.mocked(createDeviceEnrollment);

describe('<LendDeviceSection />', () => {
  it("crée un code pour le patient et l'affiche en QR et en clair", async () => {
    create.mockResolvedValue('ABCDEFGHJKMNPQRSTUVWXYZ234567892');
    render(<LendDeviceSection patientId="patient-1" />);
    expect(screen.getByRole('button', { name: 'Créer le code' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Nom de l'appareil"), 'Tensiomètre 3');
    await userEvent.selectOptions(screen.getByLabelText('Façon de relever les mesures'), 'ble_standard');
    await userEvent.click(screen.getByRole('button', { name: 'Créer le code' }));
    expect(create).toHaveBeenCalledWith('patient-1', 'Tensiomètre 3', 'ble_standard');
    const img = await screen.findByRole('img', { name: "Code QR d'inscription de l'appareil" });
    expect(atob(img.getAttribute('src')!.split(',')[1])).toBe(
      'CRONCARE-ENROLL:1:ABCDEFGHJKMNPQRSTUVWXYZ234567892',
    );
    expect(screen.getByText('ABCD EFGH JKMN PQRS TUVW XYZ2 3456 7892')).toBeInTheDocument();
    expect(screen.getByText(/Valable 24 heures/)).toBeInTheDocument();
  });
});
