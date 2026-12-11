import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const { suggest, propose } = vi.hoisted(() => ({ suggest: vi.fn(), propose: vi.fn() }));
vi.mock('../api', () => ({ suggestMedications: suggest, proposeMedication: propose }));
import { PrescriptionForm } from './PrescriptionForm';

beforeEach(() => {
  suggest.mockReset().mockResolvedValue([]);
  propose.mockReset().mockResolvedValue('cand-1');
});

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

  describe('suggestions de médicaments (#212)', () => {
    const initial = (over: Record<string, unknown> = {}) => ({
      medication: 'Exemplium',
      dosage: '1 cp',
      times_of_day: ['08:00'],
      start_date: '2026-11-10',
      end_date: '',
      missed_dose_note: '',
      ...over,
    });
    const save = () => userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    it('nom absent de la liste : proposé comme candidat à l’enregistrement, le lien est envoyé', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(<PrescriptionForm onSubmit={onSubmit} onCancel={vi.fn()} />);
      await userEvent.type(screen.getByLabelText('Médicament'), 'Nouveaumed');
      await userEvent.type(screen.getByLabelText('Dosage'), '1 g');
      expect(screen.getByText("Ce nom sera proposé à l'équipe pour validation.")).toBeInTheDocument();
      await save();
      expect(propose).toHaveBeenCalledWith('Nouveaumed');
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ medication: 'Nouveaumed', glossary_id: 'cand-1' }),
      );
    });

    it('suggestion choisie : pas de nouvelle proposition, le lien du glossaire est envoyé', async () => {
      suggest.mockResolvedValue([{ id: 'g1', latinName: 'Alpha', activeIngredient: null, validated: true }]);
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(<PrescriptionForm onSubmit={onSubmit} onCancel={vi.fn()} />);
      await userEvent.type(screen.getByLabelText('Médicament'), 'al');
      await userEvent.click(await screen.findByRole('option', { name: 'Alpha' }, { timeout: 2000 }));
      await userEvent.type(screen.getByLabelText('Dosage'), '1 g');
      await save();
      expect(propose).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ medication: 'Alpha', glossary_id: 'g1' }),
      );
    });

    it('le candidat ne peut pas être enregistré (nom refusé, panne) : la prescription s’enregistre quand même, sans lien', async () => {
      propose.mockRejectedValue(new Error('nom invalide'));
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(<PrescriptionForm onSubmit={onSubmit} onCancel={vi.fn()} />);
      await userEvent.type(screen.getByLabelText('Médicament'), 'Mésalazine');
      await userEvent.type(screen.getByLabelText('Dosage'), '1 g');
      await save();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ medication: 'Mésalazine', glossary_id: null }),
      );
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('modification sans changer le nom : rien n’est proposé, le lien existant est conservé', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const { unmount } = render(
        <PrescriptionForm initial={initial({ glossary_id: 'g9' })} onSubmit={onSubmit} onCancel={vi.fn()} />,
      );
      await save();
      expect(propose).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ glossary_id: 'g9' }));
      unmount();
      onSubmit.mockClear();
      render(<PrescriptionForm initial={initial()} onSubmit={onSubmit} onCancel={vi.fn()} />);
      await save();
      expect(propose).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ glossary_id: null }));
    });

    it('modification avec un autre nom : le lien est retiré puis un candidat est proposé', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(
        <PrescriptionForm initial={initial({ glossary_id: 'g9' })} onSubmit={onSubmit} onCancel={vi.fn()} />,
      );
      await userEvent.type(screen.getByLabelText('Médicament'), 'X');
      await save();
      expect(propose).toHaveBeenCalledWith('ExempliumX');
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ medication: 'ExempliumX', glossary_id: 'cand-1' }),
      );
    });
  });
});
