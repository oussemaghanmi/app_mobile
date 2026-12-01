import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '@/i18n';
import type { AsyncState } from '@/lib/useAsync';
import type { ExplainResult, Treatment, TreatmentLists } from '../types';

const ok = <T,>(data: T): AsyncState<T> => ({ data, loading: false, error: null, reload: vi.fn() });
const treat = (over: Partial<Treatment>): Treatment => ({
  key: 'rx1',
  prescriptionId: 'rx1',
  version: null,
  medication: 'Évaluamol',
  dosage: '2 comprimés',
  timesOfDay: ['08:00:00', '20:00:00'],
  startDate: '2026-11-01',
  endDate: null,
  kind: 'current',
  validFrom: null,
  ...over,
});
let lists: TreatmentLists;
let availability: Record<string, boolean | null>;
const { ask, consentState } = vi.hoisted(() => ({
  ask: vi.fn(),
  consentState: { on: false, set: vi.fn() },
}));
// Le vrai hook (base, copie locale, échecs) est testé dans consentements/hooks.test.tsx : ici, seulement son état.
vi.mock('@/features/consentements/hooks', () => ({
  useFeatureConsent: () => ({ enabled: consentState.on, ready: true, error: false, set: consentState.set }),
}));
vi.mock('../hooks', () => ({
  useTreatments: () => ok(lists),
  useNoticeAvailability: () => ok(availability),
}));
vi.mock('../api', () => ({ askExplanation: ask }));
vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { id: 'p1', role: 'patient' } }),
}));

import TreatmentsScreen from './TreatmentsScreen';
import TreatmentDetail from './TreatmentDetail';
import { ExplainToggle } from './ExplainToggle';

const answer = (over: Partial<Extract<ExplainResult, { kind: 'answer' }>> = {}): ExplainResult => ({
  kind: 'answer',
  points: [
    {
      passage_id: 'a',
      section: 'Comment prendre',
      quote: "Avalez le comprimé de 25 mg avec un verre d'eau",
      explanation: 'Prenez Évaluamol (إيفالوامول) avec un verre d’eau.',
    },
  ],
  displayName: 'Évaluamol',
  oldDate: null,
  notice: {
    title: 'Évaluamol — notice',
    version: 2,
    documentDate: '2024-01-01',
    isExact: true,
    source: 'Démonstration',
    sourceUrl: null,
    validatedBy: 'Pharmacien·ne de démonstration',
    validatedAt: '2024-01-05T10:00:00Z',
  },
  remaining: 7,
  ...over,
});

const detail = (key: string) =>
  render(
    <MemoryRouter initialEntries={[`/patient/treatments/${key}`]}>
      <Routes>
        <Route path="/patient/treatments/:id" element={<TreatmentDetail />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  consentState.on = false;
  consentState.set.mockReset();
  ask.mockReset();
  availability = {};
  lists = {
    current: [treat({})],
    past: [
      treat({
        key: 'rx2',
        prescriptionId: 'rx2',
        medication: 'Ancien',
        kind: 'stopped',
        endDate: '2026-09-30',
      }),
      treat({
        key: 'rx1.v1',
        version: 1,
        kind: 'older',
        dosage: '1 comprimé',
        validFrom: '2026-10-01T09:00:00Z',
      }),
    ],
  };
});
afterEach(async () => {
  localStorage.clear();
  await act(() => i18n.changeLanguage('fr'));
  vi.restoreAllMocks();
});

describe('<TreatmentsScreen />', () => {
  const screenRender = () =>
    render(
      <MemoryRouter>
        <TreatmentsScreen />
      </MemoryRouter>,
    );

  it('en cours puis anciens (arrêtés et versions antérieures), valeurs telles qu’enregistrées', () => {
    screenRender();
    const current = screen.getByRole('region', { name: 'En cours' });
    expect(within(current).getByText('Évaluamol')).toBeInTheDocument();
    expect(current).toHaveTextContent('Dosage : 2 comprimés');
    expect(current).toHaveTextContent('08:00 · 20:00');
    const past = screen.getByRole('region', { name: 'Anciens traitements' });
    expect(past).toHaveTextContent('Arrêté');
    expect(past).toHaveTextContent('Version du');
    expect(past).toHaveTextContent('Dosage : 1 comprimé');
    expect(within(past).getAllByRole('link')).toHaveLength(2);
  });

  it('fonction éteinte (défaut) : liste visible, bandeau vers les Paramètres', () => {
    screenRender();
    expect(screen.getByText(/Les explications sont désactivées/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ouvrir les Paramètres' })).toHaveAttribute(
      'href',
      '/patient/settings',
    );
    expect(screen.getAllByRole('link', { name: /Évaluamol|Ancien/ }).length).toBeGreaterThan(0);
  });

  it('fonction activée : pas de bandeau', () => {
    consentState.on = true;
    screenRender();
    expect(screen.queryByText(/Les explications sont désactivées/)).toBeNull();
  });

  it('sans notice : « Pas de notice disponible » ; notice inconnue : dit non vérifiée, jamais « absente »', () => {
    availability = { rx1: false, rx2: null, 'rx1.v1': true };
    screenRender();
    expect(screen.getAllByText(/Pas de notice disponible dans l'application/)).toHaveLength(1);
    expect(screen.getAllByText('Disponibilité de la notice non vérifiée.')).toHaveLength(1);
  });

  it('aucun traitement : message', () => {
    lists = { current: [], past: [] };
    screenRender();
    expect(screen.getByText('Aucun traitement enregistré.')).toBeInTheDocument();
  });
});

describe('<TreatmentDetail />', () => {
  const enable = () => {
    consentState.on = true;
  };

  it('consentement refusé : valeurs visibles, aucune question possible, aucun appel', () => {
    detail('rx1');
    expect(screen.getByRole('heading', { level: 1, name: 'Évaluamol' })).toBeInTheDocument();
    expect(screen.getByText(/^Dosage :/)).toHaveTextContent('Dosage : 2 comprimés');
    expect(screen.getByText(/Activez-les dans les Paramètres/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Poser la question' })).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it('hors connexion : valeurs visibles, pas d’explication', () => {
    enable();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    detail('rx1');
    expect(screen.getByText(/^Dosage :/)).toHaveTextContent('Dosage : 2 comprimés');
    expect(screen.getByText(/vous êtes hors connexion/i)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('traitement inconnu : message', () => {
    detail('zzz');
    expect(screen.getByRole('alert')).toHaveTextContent('Ce traitement est introuvable.');
  });

  it('question suggérée : appel avec le traitement, la question et la langue ; chargement annoncé', async () => {
    enable();
    let release!: (r: ExplainResult) => void;
    ask.mockReturnValue(new Promise<ExplainResult>((r) => (release = r)));
    detail('rx1');
    await userEvent.click(screen.getByRole('button', { name: 'À quoi sert ce médicament ?' }));
    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'rx1' }),
      'À quoi sert ce médicament ?',
      'fr',
    );
    expect(screen.getByRole('status')).toHaveTextContent('Je cherche dans la notice');
    await act(async () => release({ kind: 'not_found' }));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('champ libre : question envoyée ; bouton inactif tant que le champ est vide', async () => {
    enable();
    ask.mockResolvedValue({ kind: 'not_found' });
    detail('rx1');
    const submit = screen.getByRole('button', { name: 'Poser la question' });
    expect(submit).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Votre question/), '  Et le pamplemousse ?  ');
    await userEvent.click(submit);
    expect(ask).toHaveBeenCalledWith(expect.anything(), 'Et le pamplemousse ?', 'fr');
  });

  it('réponse : citation française toujours visible (dir=ltr, lang=fr), source, validateur, étiquette IA, avertissement', async () => {
    enable();
    ask.mockResolvedValue(answer());
    detail('rx1');
    await userEvent.click(screen.getByRole('button', { name: 'À quoi sert ce médicament ?' }));
    const quote = await screen.findByText("Avalez le comprimé de 25 mg avec un verre d'eau");
    expect(quote.closest('blockquote')).toHaveAttribute('dir', 'ltr');
    expect(quote.closest('blockquote')).toHaveAttribute('lang', 'fr');
    expect(quote).toBeVisible();
    expect(
      screen.getByText(/Résumé généré par une IA, à partir de la notice \(en français\)/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Ne remplace pas l'avis de votre médecin/)).toBeInTheDocument();
    expect(screen.getByText(/Notice utilisée : Évaluamol — notice, version 2/)).toBeInTheDocument();
    expect(screen.getByText('Source : Démonstration')).toBeInTheDocument();
    expect(screen.getByText(/Validée par Pharmacien·ne de démonstration le/)).toBeInTheDocument();
    expect(screen.queryByText(/version la plus proche/)).toBeNull();
    expect(screen.queryByText(/^Ordonnance du/)).toBeNull();
  });

  it('« Pourquoi je vois ça ? » déplie données utilisées, méthode et limites', async () => {
    enable();
    ask.mockResolvedValue(answer());
    detail('rx1');
    await userEvent.click(screen.getByRole('button', { name: 'À quoi sert ce médicament ?' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Pourquoi je vois ça ?' }));
    const region = screen.getByRole('region', { name: 'Pourquoi je vois ça ?' });
    expect(region).toHaveTextContent('journal privé ne sont jamais envoyés');
    expect(region).toHaveTextContent('ne sont pas conservées');
  });

  it('ancienne version : « Ordonnance du … », valeurs d’époque, version de notice la plus proche signalée', async () => {
    enable();
    const base = answer() as Extract<ExplainResult, { kind: 'answer' }>;
    ask.mockResolvedValue(answer({ oldDate: '2026-10-01', notice: { ...base.notice, isExact: false } }));
    detail('rx1.v1');
    expect(screen.getByText(/^Dosage :/)).toHaveTextContent('Dosage : 1 comprimé');
    expect(screen.getAllByText(/Ordonnance du/).length).toBe(1);
    await userEvent.click(screen.getByRole('button', { name: 'À quoi sert ce médicament ?' }));
    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'rx1.v1', version: 1 }),
      expect.any(String),
      'fr',
    );
    await screen.findByText(/version la plus proche/);
    expect(screen.getAllByText(/Ordonnance du/).length).toBe(2);
  });

  it('refus : message clair, puis question à poser au médecin préparée (à lire ou copier, rien d’envoyé)', async () => {
    enable();
    ask.mockResolvedValue({ kind: 'not_found' });
    detail('rx1');
    await userEvent.type(screen.getByLabelText(/Votre question/), 'Et le pamplemousse ?');
    await userEvent.click(screen.getByRole('button', { name: 'Poser la question' }));
    expect(await screen.findByText(/Je ne trouve pas cela dans la notice/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Poser la question à mon médecin' }));
    const box = screen.getByRole('textbox', { name: 'Question à poser à mon médecin' });
    expect(box).toHaveValue(
      'Bonjour, à propos de mon traitement Évaluamol (2 comprimés) : Et le pamplemousse ?',
    );
    expect(box).toHaveAttribute('readonly');
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('renvoi au médecin (dose, oubli) : message dédié ; signe d’alerte : urgence avec appel du SAMU', async () => {
    enable();
    ask.mockResolvedValueOnce({ kind: 'ask_doctor' });
    detail('rx1');
    await userEvent.click(screen.getByRole('button', { name: 'À quoi sert ce médicament ?' }));
    expect(await screen.findByText(/ne peux rien vous conseiller/)).toBeInTheDocument();
    ask.mockResolvedValueOnce({ kind: 'alert' });
    await userEvent.click(screen.getByRole('button', { name: 'À quoi sert ce médicament ?' }));
    expect(await screen.findByRole('link', { name: 'Appeler le SAMU (190)' })).toHaveAttribute(
      'href',
      'tel:190',
    );
  });

  it('erreurs de la fonction : message par raison', async () => {
    enable();
    ask.mockResolvedValue({ kind: 'error', reason: 'daily_limit' });
    detail('rx1');
    await userEvent.click(screen.getByRole('button', { name: 'À quoi sert ce médicament ?' }));
    expect(await screen.findByText(/limite de questions pour aujourd'hui/)).toBeInTheDocument();
  });

  it('arabe : citation française en LTR dans une interface RTL, nom latin conservé', async () => {
    enable();
    await act(() => i18n.changeLanguage('ar'));
    ask.mockResolvedValue(answer());
    detail('rx1');
    await userEvent.click(screen.getByRole('button', { name: 'ما فائدة هذا الدواء؟' }));
    await waitFor(() => expect(document.querySelector('blockquote')).not.toBeNull());
    const quote = document.querySelector('blockquote')!;
    expect(quote).toHaveAttribute('dir', 'ltr');
    expect(quote).toHaveAttribute('lang', 'fr');
    expect(document.body).toHaveTextContent('Évaluamol (إيفالوامول)');
  });
});

describe('<ExplainToggle />', () => {
  it('désactivé par défaut ; un clic demande l’enregistrement du consentement (en base)', async () => {
    render(<ExplainToggle patientId="p1" />);
    const box = screen.getByRole('checkbox', { name: 'Activer les explications de la notice' });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    expect(consentState.set).toHaveBeenCalledWith(true);
  });
  it('activé : décocher demande le retrait', async () => {
    consentState.on = true;
    render(<ExplainToggle patientId="p1" />);
    const box = screen.getByRole('checkbox', { name: 'Activer les explications de la notice' });
    expect(box).toBeChecked();
    await userEvent.click(box);
    expect(consentState.set).toHaveBeenCalledWith(false);
  });
});
