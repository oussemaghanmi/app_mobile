import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { MedicationSuggestion } from '../api';

const { suggest } = vi.hoisted(() => ({ suggest: vi.fn() }));
vi.mock('../api', () => ({ suggestMedications: suggest }));
import { DEBOUNCE_MS, MIN_LETTERS, MedicationCombobox } from './MedicationCombobox';

const sug = (
  id: string,
  latinName: string,
  over: Partial<MedicationSuggestion> = {},
): MedicationSuggestion => ({
  id,
  latinName,
  activeIngredient: null,
  validated: true,
  ...over,
});

function Harness({ onState }: { onState?: (v: { name: string; id: string | null }) => void }) {
  const [v, setV] = useState<{ name: string; id: string | null }>({ name: '', id: null });
  return (
    <MedicationCombobox
      label="Médicament"
      value={v.name}
      glossaryId={v.id}
      onChange={(name, id) => {
        setV({ name, id });
        onState?.({ name, id });
      }}
    />
  );
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  suggest.mockReset();
  suggest.mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

const typeAndWait = async (text: string) => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.type(screen.getByRole('combobox', { name: 'Médicament' }), text);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 10);
  });
  return user;
};

describe('<MedicationCombobox />', () => {
  it('motif combobox : rôles et attributs ARIA', async () => {
    suggest.mockResolvedValue([sug('a', 'Alpha')]);
    render(<Harness />);
    const box = screen.getByRole('combobox', { name: 'Médicament' });
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(box).toHaveAttribute('aria-autocomplete', 'list');
    expect(box).toHaveAttribute('dir', 'ltr');
    await typeAndWait('al');
    expect(box).toHaveAttribute('aria-expanded', 'true');
    const list = screen.getByRole('listbox');
    expect(box.getAttribute('aria-controls')).toBe(list.id);
  });

  it('suggestions dans l’ordre reçu, nom latin et ingrédient actif, « non validé » en toutes lettres', async () => {
    suggest.mockResolvedValue([
      sug('a', 'Alpha', { activeIngredient: 'alphaine' }),
      sug('b', 'Alphabet', { validated: false }),
      sug('c', 'Alphonse'),
    ]);
    render(<Harness />);
    await typeAndWait('al');
    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Alphaalphaine', 'AlphabetNon validé', 'Alphonse']);
    expect(options[1]).toHaveTextContent('Non validé');
    expect(options[0]).not.toHaveTextContent('Non validé');
    expect(screen.getAllByRole('option').every((o) => o.querySelector('bdi[dir="ltr"]'))).toBe(true);
    expect(screen.getByRole('status')).toHaveTextContent('Suggestions disponibles : 3');
  });

  it('une seule lettre : pas de recherche ; deux lettres : recherche avec le texte écrit', async () => {
    render(<Harness />);
    await typeAndWait('a');
    expect(suggest).not.toHaveBeenCalled();
    await typeAndWait('l');
    expect(MIN_LETTERS).toBe(2);
    expect(suggest).toHaveBeenCalledTimes(1);
    expect(suggest).toHaveBeenCalledWith('al');
  });

  it('retardée : une seule recherche pour une frappe rapide', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime, delay: 20 });
    render(<Harness />);
    await user.type(screen.getByRole('combobox'), 'alpha');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 10);
    });
    expect(suggest).toHaveBeenCalledTimes(1);
    expect(suggest).toHaveBeenCalledWith('alpha');
  });

  it('choisir une suggestion renseigne le nom et le lien du glossaire, et ferme la liste sans nouvelle recherche', async () => {
    suggest.mockResolvedValue([sug('g1', 'Alpha')]);
    const seen: Array<{ name: string; id: string | null }> = [];
    render(<Harness onState={(v) => seen.push(v)} />);
    const user = await typeAndWait('al');
    await user.click(screen.getByRole('option', { name: 'Alpha' }));
    expect(seen[seen.length - 1]).toEqual({ name: 'Alpha', id: 'g1' });
    expect(screen.getByRole('combobox')).toHaveValue('Alpha');
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
    });
    expect(suggest).toHaveBeenCalledTimes(1);
    // le nom est lié : pas d'invite « sera proposé »
    expect(screen.queryByText(/sera proposé à l'équipe/)).toBeNull();
  });

  it('nom modifié après le choix : le lien du glossaire est retiré', async () => {
    suggest.mockResolvedValue([sug('g1', 'Alpha')]);
    const seen: Array<{ name: string; id: string | null }> = [];
    render(<Harness onState={(v) => seen.push(v)} />);
    const user = await typeAndWait('al');
    await user.click(screen.getByRole('option', { name: 'Alpha' }));
    await user.type(screen.getByRole('combobox'), 'X');
    expect(seen[seen.length - 1]).toEqual({ name: 'AlphaX', id: null });
  });

  it('écriture libre : jamais bloqué, l’invite dit que le nom sera proposé à l’équipe', async () => {
    render(<Harness />);
    await typeAndWait('zzz');
    expect(screen.getByRole('combobox')).toHaveValue('zzz');
    expect(screen.getByText("Ce nom sera proposé à l'équipe pour validation.")).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveAccessibleDescription(
      "Ce nom sera proposé à l'équipe pour validation.",
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Aucune suggestion : vous pouvez écrire le nom librement.',
    );
  });

  it('erreur de réseau : le champ reste libre, aucun message bloquant', async () => {
    suggest.mockRejectedValue(new Error('hors connexion'));
    render(<Harness />);
    await typeAndWait('alpha');
    expect(screen.getByRole('combobox')).toHaveValue('alpha');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('option')).toBeNull();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('réponse tardive ignorée : seule la dernière frappe compte', async () => {
    let releaseFirst!: (r: MedicationSuggestion[]) => void;
    suggest
      .mockImplementationOnce(() => new Promise<MedicationSuggestion[]>((r) => (releaseFirst = r)))
      .mockResolvedValueOnce([sug('n', 'Nouveau')]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Harness />);
    const box = screen.getByRole('combobox');
    await user.type(box, 'al');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 10);
    });
    await user.type(box, 'p');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 10);
    });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Nouveau']);
    await act(async () => releaseFirst([sug('o', 'Ancien')]));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Nouveau']);
  });

  it('clavier : flèches, Entrée choisit (sans envoyer le formulaire), Échap ferme', async () => {
    suggest.mockResolvedValue([sug('a', 'Alpha'), sug('b', 'Alphabet')]);
    const seen: Array<{ name: string; id: string | null }> = [];
    render(<Harness onState={(v) => seen.push(v)} />);
    const user = await typeAndWait('al');
    const box = screen.getByRole('combobox');
    await user.keyboard('{ArrowDown}');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[0].id);
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowDown}');
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true'); // revient en bas
    await user.keyboard('{Escape}');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(box).toHaveValue('al');
    await user.keyboard('{ArrowDown}');
    expect(box).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Enter}');
    expect(seen[seen.length - 1]?.id).toBe('a'); // la flèche repart de la dernière option active (b) vers la suivante (a)
  });

  it('cibles d’au moins 44 px (classe min-h-11) pour le champ et les options', async () => {
    suggest.mockResolvedValue([sug('a', 'Alpha')]);
    render(<Harness />);
    await typeAndWait('al');
    expect(screen.getByRole('combobox').className).toContain('min-h-11');
    expect(screen.getByRole('option').className).toContain('min-h-11');
  });

  it('la liste ne montre que des noms : pas de posologie ni de dosage', async () => {
    suggest.mockResolvedValue([sug('a', 'Alpha', { activeIngredient: 'alphaine' })]);
    render(<Harness />);
    await typeAndWait('al');
    expect(screen.getByRole('listbox').textContent).not.toMatch(/\d\s?(mg|g|ml)|comprimé|dose/i);
    fireEvent.blur(screen.getByRole('combobox'));
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false');
  });
});
