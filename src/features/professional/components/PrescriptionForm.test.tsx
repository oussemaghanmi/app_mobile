import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PrescriptionForm } from './PrescriptionForm';

describe('<PrescriptionForm />', () => {
  it('envoie médicament, dosage et plusieurs horaires', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PrescriptionForm onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText('Médicament'), 'Mésalazine');
    await userEvent.type(screen.getByLabelText('Dosage'), '1 g');
    await userEvent.click(screen.getByRole('button', { name: '+ Ajouter un horaire' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ medication: 'Mésalazine', dosage: '1 g', times_of_day: ['08:00', '12:00'] }),
    );
  });

  it('refuse une date de fin avant la date de début', async () => {
    const onSubmit = vi.fn();
    render(
      <PrescriptionForm
        initial={{
          medication: 'X',
          dosage: 'Y',
          times_of_day: ['08:00'],
          start_date: '2026-11-10',
          end_date: '2026-11-01',
          missed_dose_note: '',
        }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSubmit).not.toHaveBeenCalled();
    // bloqué par la validation native (min) ou par le contrôle applicatif
    const end = screen.getByLabelText('Fin (facultatif)') as HTMLInputElement;
    expect(end.validity.valid === false || screen.queryByRole('alert') !== null).toBe(true);
  });

  describe('note « si le patient oublie une prise » (#203)', () => {
    const fill = async () => {
      await userEvent.type(screen.getByLabelText('Médicament'), 'Mésalazine');
      await userEvent.type(screen.getByLabelText('Dosage'), '1 g');
    };
    const noteField = () => screen.getByLabelText(/Que faire si le patient oublie une prise/);

    it('champ facultatif, vide par défaut : rien n’est envoyé comme consigne', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(<PrescriptionForm onSubmit={onSubmit} onCancel={vi.fn()} />);
      expect(noteField()).toHaveValue('');
      await fill();
      await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ missed_dose_note: '' }));
    });

    it('envoie le texte saisi tel quel (lignes comprises), sans valeur par défaut médicale', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(<PrescriptionForm onSubmit={onSubmit} onCancel={vi.fn()} />);
      await fill();
      await userEvent.type(noteField(), 'Ne pas doubler.{enter}Appeler le cabinet.');
      await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ missed_dose_note: 'Ne pas doubler.\nAppeler le cabinet.' }),
      );
    });

    it('limite de 500 caractères avec compteur', async () => {
      render(<PrescriptionForm onSubmit={vi.fn()} onCancel={vi.fn()} />);
      expect(noteField()).toHaveAttribute('maxlength', '500');
      expect(screen.getByText('0 / 500 caractères')).toBeInTheDocument();
      await userEvent.type(noteField(), 'abc');
      expect(screen.getByText('3 / 500 caractères')).toBeInTheDocument();
    });

    it('affiche la note existante, modifiable ; l’effacer envoie une note vide', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(
        <PrescriptionForm
          initial={{
            medication: 'X',
            dosage: 'Y',
            times_of_day: ['08:00'],
            start_date: '2026-11-10',
            end_date: '',
            missed_dose_note: 'Consigne du médecin',
          }}
          onSubmit={onSubmit}
          onCancel={vi.fn()}
        />,
      );
      expect(noteField()).toHaveValue('Consigne du médecin');
      await userEvent.clear(noteField());
      await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ missed_dose_note: '' }));
    });

    it('indique que le patient la lit telle quelle', () => {
      render(<PrescriptionForm onSubmit={vi.fn()} onCancel={vi.fn()} />);
      expect(screen.getByText(/ne la modifie, ne la traduit ni ne la résume/)).toBeInTheDocument();
    });
  });
});
