import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { suggestMedications, type MedicationSuggestion } from '../api';

/** Nombre de lettres avant la première suggestion (choix de #212 : 2, pour ne pas interroger la base à chaque lettre). */
export const MIN_LETTERS = 2;
/** Délai après la dernière frappe avant d'interroger la base. */
export const DEBOUNCE_MS = 250;

interface Props {
  label: string;
  value: string;
  /** Ligne du glossaire choisie ; null = nom libre. */
  glossaryId: string | null;
  onChange: (name: string, glossaryId: string | null) => void;
}

/**
 * Champ « Médicament » avec suggestions (#212, base : #211). Le médecin n'est JAMAIS bloqué : il choisit une suggestion ou
 * écrit librement ; hors connexion ou en cas d'erreur, le champ reste un champ libre, sans message bloquant. Motif
 * ARIA « combobox » (liste, flèches, Entrée, Échap, annonce du nombre de résultats). Que des NOMS (jamais de posologie ni
 * de conseil), en lettres latines, `dir="ltr"` même dans une interface arabe. Une réponse tardive est ignorée.
 */
export function MedicationCombobox({ label, value, glossaryId, onChange }: Props) {
  const { t } = useTranslation();
  const uid = useId();
  const listId = `${uid}-list`;
  const [items, setItems] = useState<MedicationSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [announce, setAnnounce] = useState('');
  const request = useRef(0);
  const typed = useRef(false);

  useEffect(() => {
    // Seule une frappe déclenche une recherche : choisir une suggestion ou ouvrir un formulaire prérempli n'en lance pas.
    if (!typed.current) return;
    const q = value.trim();
    const mine = ++request.current;
    if (q.length < MIN_LETTERS) {
      setItems([]);
      setOpen(false);
      setAnnounce('');
      return;
    }
    const timer = setTimeout(() => {
      suggestMedications(q)
        .then((rows) => {
          if (mine !== request.current) return; // réponse tardive : une frappe plus récente est partie
          setItems(rows);
          setActive(-1);
          setOpen(rows.length > 0);
          setAnnounce(
            rows.length > 0 ? t('pro.rx.suggestCount', { count: rows.length }) : t('pro.rx.suggestNone'),
          );
        })
        .catch(() => {
          if (mine !== request.current) return;
          setItems([]);
          setOpen(false);
          setAnnounce(''); // erreur ou hors connexion : champ libre, sans message
        });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value, t]);

  const choose = (s: MedicationSuggestion) => {
    typed.current = false;
    request.current++; // ignore toute réponse encore en route
    setOpen(false);
    setItems([]);
    setActive(-1);
    setAnnounce('');
    onChange(s.latinName, s.id);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && items.length > 0) {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % items.length);
    } else if (e.key === 'ArrowUp' && items.length > 0) {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i <= 0 ? items.length - 1 : i - 1));
    } else if (e.key === 'Enter' && open && active >= 0) {
      e.preventDefault(); // choisit la suggestion au lieu d'envoyer le formulaire
      choose(items[active]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    }
  };

  const free = value.trim().length >= MIN_LETTERS && glossaryId === null;
  return (
    <div className="relative text-sm">
      <label htmlFor={`${uid}-input`}>{label}</label>
      <input
        id={`${uid}-input`}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${uid}-opt-${active}` : undefined}
        aria-describedby={free ? `${uid}-help` : undefined}
        required
        maxLength={120}
        autoComplete="off"
        dir="ltr"
        className="input mt-1 min-h-11 text-start"
        value={value}
        onChange={(e) => {
          typed.current = true;
          onChange(e.target.value, null); // le nom change : le lien du glossaire ne désigne plus ce médicament
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label={t('pro.rx.suggestListLabel')}
        hidden={!open}
        className="absolute inset-x-0 z-10 mt-1 max-h-64 overflow-auto rounded-xl border border-ink/20 bg-white shadow-md"
      >
        {items.map((s, i) => (
          <li
            key={s.id}
            id={`${uid}-opt-${i}`}
            role="option"
            aria-selected={i === active}
            className={`flex min-h-11 cursor-pointer flex-col justify-center px-3 py-1 ${i === active ? 'bg-sage/20' : ''}`}
            // mouseDown (avant le blur du champ) : le choix n'est pas perdu quand la liste se ferme
            onMouseDown={(e) => {
              e.preventDefault();
              choose(s);
            }}
          >
            <span className="flex flex-wrap items-center gap-2">
              <bdi dir="ltr" className="font-medium">
                {s.latinName}
              </bdi>
              {!s.validated && (
                <span className="rounded-full bg-terracotta/10 px-2 py-0.5 text-xs">
                  {t('pro.rx.suggestUnvalidated')}
                </span>
              )}
            </span>
            {s.activeIngredient && (
              <bdi dir="ltr" className="text-xs text-ink/70">
                {s.activeIngredient}
              </bdi>
            )}
          </li>
        ))}
      </ul>
      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>
      {free && (
        <p id={`${uid}-help`} className="mt-1 text-xs text-ink/70">
          {t('pro.rx.suggestWillPropose')}
        </p>
      )}
    </div>
  );
}
