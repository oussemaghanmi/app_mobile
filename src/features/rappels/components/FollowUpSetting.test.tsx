import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { seriousViolations } from '@/test/axe';
import { readFollowUpSettings } from '../followups';
import { FOLLOWUPS_CHANGED } from '../hooks';
import { explainDelays } from '../explain';
import { FollowUpSetting } from './FollowUpSetting';

describe('FollowUpSetting (#204)', () => {
  beforeEach(() => localStorage.clear());

  it('désactivé par défaut ; activer propose le délai (60 minutes par défaut) et reprogramme', async () => {
    const changed = vi.fn();
    window.addEventListener(FOLLOWUPS_CHANGED, changed);
    render(<FollowUpSetting />);
    const box = screen.getByRole('checkbox', { name: "Me redemander si je n'ai pas coché ma prise" });
    expect(box).not.toBeChecked();
    expect(screen.queryByLabelText('Me redemander après')).toBeNull();
    await userEvent.click(box);
    expect(screen.getByLabelText('Me redemander après')).toHaveValue('60');
    await userEvent.selectOptions(screen.getByLabelText('Me redemander après'), '90');
    expect(readFollowUpSettings()).toMatchObject({
      enabled: true,
      delayMinutes: 90,
      adaptive: false,
      evening: false,
    });
    expect(changed).toHaveBeenCalledTimes(2);
    window.removeEventListener(FOLLOWUPS_CHANGED, changed);
  });

  it('« Adapter à ma routine » : désactivé par défaut ; explique ce qui est utilisé ; « Pourquoi ce délai ? »', async () => {
    const explain = vi.fn(async () => ({
      slots: [
        {
          slot: 'rx@08:00',
          label: 'MedA · 08:00',
          samples: 12,
          medianMinutes: 40,
          delayMinutes: 55,
          adapted: true,
          excludedLate: 0,
          excludedGrouped: 0,
        },
      ],
      stats: { sent: 3, checkedWithin30: 2 },
    }));
    render(<FollowUpSetting explain={explain} />);
    await userEvent.click(
      screen.getByRole('checkbox', { name: "Me redemander si je n'ai pas coché ma prise" }),
    );
    const adapt = screen.getByRole('checkbox', { name: /Adapter à ma routine/ });
    expect(adapt).not.toBeChecked();
    await userEvent.click(adapt);
    expect(readFollowUpSettings().adaptive).toBe(true);
    expect(screen.getByText(/rien n'est envoyé/)).toBeInTheDocument();
    expect(screen.getByText(/L'heure prescrite ne change jamais/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Pourquoi ce délai ?' }));
    expect(
      await screen.findByText(/40 min après l'heure \(12 prises retenues\) ; second rappel après 55 min/),
    ).toBeInTheDocument();
    expect(screen.getByText(/3 second\(s\) rappel\(s\) envoyé\(s\), dont 2/)).toBeInTheDocument();
  });

  it('axe : aucune violation sérieuse', async () => {
    const { container } = render(<FollowUpSetting />);
    await userEvent.click(
      screen.getByRole('checkbox', { name: "Me redemander si je n'ai pas coché ma prise" }),
    );
    await userEvent.click(screen.getByRole('checkbox', { name: /Adapter à ma routine/ }));
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Rappel du soir si des prises ne sont pas cochées' }),
    );
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('explainDelays : délai par créneau calculé à partir des cochages téléchargés', async () => {
    const now = new Date(2026, 10, 30, 12, 0);
    const intakes = Array.from({ length: 10 }, (_, d) => {
      const at = new Date(2026, 10, 19 + d, 8, 0);
      return {
        id: `i${d}`,
        scheduled_at: at.toISOString(),
        taken_at: new Date(at.getTime() + 30 * 60_000).toISOString(),
        status: 'taken' as const,
        prescription_id: 'rx',
        prescriptions: { medication: 'MedA', dosage: '' },
      };
    });
    const res = await explainDelays(
      { enabled: true, delayMinutes: 60, adaptive: true },
      now,
      async () => intakes,
    );
    expect(res.slots).toEqual([
      expect.objectContaining({
        label: 'MedA · 08:00',
        samples: 10,
        medianMinutes: 30,
        delayMinutes: 30,
        adapted: true,
      }),
    ]);
  });

  describe('rappel du soir', () => {
    const evening = () =>
      screen.getByRole('checkbox', { name: 'Rappel du soir si des prises ne sont pas cochées' });

    it('désactivé par défaut ; activer propose 21:00, reprogramme, et reste indépendant des suivis', async () => {
      const changed = vi.fn();
      window.addEventListener(FOLLOWUPS_CHANGED, changed);
      render(<FollowUpSetting />);
      expect(evening()).not.toBeChecked();
      expect(screen.queryByLabelText('Heure du rappel du soir')).toBeNull();
      await userEvent.click(evening());
      expect(screen.getByLabelText('Heure du rappel du soir')).toHaveValue('21:00');
      expect(readFollowUpSettings()).toMatchObject({ evening: true, eveningMinute: 1260, enabled: false });
      expect(changed).toHaveBeenCalledTimes(1);
      expect(screen.queryByLabelText('Me redemander après')).toBeNull(); // les suivis restent éteints
      window.removeEventListener(FOLLOWUPS_CHANGED, changed);
    });

    it('changer l’heure est enregistré en minutes depuis minuit', async () => {
      render(<FollowUpSetting />);
      await userEvent.click(evening());
      fireEvent.change(screen.getByLabelText('Heure du rappel du soir'), { target: { value: '19:30' } });
      expect(readFollowUpSettings().eveningMinute).toBe(19 * 60 + 30);
      expect(screen.getByLabelText('Heure du rappel du soir')).toHaveValue('19:30');
    });

    it('une heure invalide ou vide n’écrase pas le réglage', async () => {
      render(<FollowUpSetting />);
      await userEvent.click(evening());
      fireEvent.change(screen.getByLabelText('Heure du rappel du soir'), { target: { value: '' } });
      expect(readFollowUpSettings().eveningMinute).toBe(1260);
    });

    it('le texte dit : une seule notification, seulement s’il reste des prises, aucune consigne, aucun médicament nommé', () => {
      render(<FollowUpSetting />);
      const note = screen.getByText(/une seule notification vous demande/);
      expect(note).toHaveTextContent("seulement s'il en reste à cocher");
      expect(note).toHaveTextContent('Elle ne dit pas quoi faire et ne nomme aucun médicament');
    });

    it('réglage relu au rechargement ; une heure corrompue retombe sur 21:00', () => {
      localStorage.setItem(
        'croncare.followUps',
        JSON.stringify({ enabled: false, evening: true, eveningMinute: 1100 }),
      );
      expect(readFollowUpSettings()).toMatchObject({ evening: true, eveningMinute: 1100 });
      localStorage.setItem('croncare.followUps', JSON.stringify({ evening: true, eveningMinute: 99999 }));
      expect(readFollowUpSettings().eveningMinute).toBe(1260);
      localStorage.setItem('croncare.followUps', JSON.stringify({ evening: true, eveningMinute: 'x' }));
      expect(readFollowUpSettings().eveningMinute).toBe(1260);
    });
  });
});
