import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HabitChangeToggle } from './HabitChangeToggle';
import { habitEnabled } from '../habitPrefs';

beforeEach(() => localStorage.clear());

describe('<HabitChangeToggle />', () => {
  it('activé par défaut ; le décocher désactive la fonction pour ce compte, le recocher la réactive', async () => {
    render(<HabitChangeToggle patientId="p1" />);
    const box = screen.getByRole('checkbox', {
      name: 'Afficher « Changement par rapport à votre habitude »',
    });
    expect(box).toBeChecked();
    await userEvent.click(box);
    expect(box).not.toBeChecked();
    expect(habitEnabled('p1')).toBe(false);
    expect(habitEnabled('p2')).toBe(true);
    await userEvent.click(box);
    expect(habitEnabled('p1')).toBe(true);
  });

  it('dit que le réglage est enregistré sur l’appareil et que l’affichage est hebdomadaire', () => {
    render(<HabitChangeToggle patientId="p1" />);
    expect(screen.getByText(/au plus une fois par semaine/)).toBeInTheDocument();
    expect(screen.getByText(/enregistré sur cet appareil/)).toBeInTheDocument();
  });
});
