import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import i18n from '@/i18n';
import type { ExtractResult } from '../types';

const { extractDay, executeOp, consent } = vi.hoisted(() => ({
  extractDay: vi.fn(),
  executeOp: vi.fn(),
  // état « en base » du consentement, et pannes simulées
  consent: { value: null as boolean | null, failSave: false, saved: [] as boolean[] },
}));
vi.mock('@/features/consentements/api', () => ({
  fetchConsent: async () => consent.value,
  saveConsent: async (_p: string, _f: string, enabled: boolean) => {
    if (consent.failSave) throw new Error('boom');
    consent.value = enabled;
    consent.saved.push(enabled);
  },
}));
vi.mock('../api', () => ({ extractDay, executeOp }));
const TODAY = [
  { id: 'i-matin', medication: 'Exemplium', time: '08:00' },
  { id: 'i-soir', medication: 'Exemplium', time: '20:00' },
];
vi.mock('../hooks', () => ({
  useTodayIntakes: () => ({ data: TODAY, loading: false, error: null, reload: vi.fn() }),
}));
vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { id: 'p1', role: 'patient' } }),
}));

import { clearQueue, pending } from '@/lib/offlineQueue';
import { queueKind } from '../queue';
import VoiceScreen from './VoiceScreen';
import { VoiceToggle } from './VoiceToggle';

const SENTENCE = "Douleur 5 sur 10, trois selles, j'ai pris celui du matin.";
const proposal = (): ExtractResult => ({
  kind: 'proposal',
  remaining: 9,
  fields: {
    pain: { value: 5, evidence: 'Douleur 5 sur 10' },
    stools: { value: 3, evidence: 'trois selles' },
    intakes: [{ intake_id: 'i-matin', status: 'taken', evidence: 'celui du matin' }],
  },
});
const enable = () => {
  consent.value = true;
};
const open = () =>
  render(
    <MemoryRouter>
      <VoiceScreen />
    </MemoryRouter>,
  );
const propose = async (text = SENTENCE) => {
  await userEvent.type(await screen.findByLabelText('Votre journée en une phrase'), text);
  await userEvent.click(screen.getByRole('button', { name: 'Proposer une saisie' }));
};

beforeEach(() => {
  localStorage.clear();
  clearQueue();
  Object.assign(consent, { value: null, failSave: false, saved: [] });
  extractDay.mockReset().mockResolvedValue(proposal());
  executeOp.mockReset().mockResolvedValue(undefined);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await act(() => i18n.changeLanguage('fr'));
});

describe('<VoiceScreen /> — consentement', () => {
  it('éteint par défaut : consentement affiché, aucun champ, aucun envoi ; saisie à la main proposée', async () => {
    open();
    const consentCard = await screen.findByRole('region', { name: 'Avant de commencer' });
    expect(consentCard).toHaveTextContent(
      'Jamais envoyés : votre nom, vos autres données de santé, votre journal privé.',
    );
    expect(consentCard).toHaveTextContent('ne sont pas conservées');
    expect(screen.queryByLabelText('Votre journée en une phrase')).toBeNull();
    expect(screen.getByRole('link', { name: 'Saisir à la main' })).toHaveAttribute(
      'href',
      '/patient/journal',
    );
    expect(extractDay).not.toHaveBeenCalled();
  });
  it('le texte de consentement ne parle PAS d’audio traité par le téléphone (non vérifié, essai #195)', async () => {
    open();
    const text = (await screen.findByRole('region', { name: 'Avant de commencer' })).textContent ?? '';
    expect(text).not.toMatch(/audio|enregistrement vocal|ne quitte pas/i);
    expect(text).toMatch(/CrohnCare ne reçoit que le texte/);
  });
  it('« J’accepte » est enregistré EN BASE, puis la fonction s’active et le champ apparaît', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: "J'accepte" }));
    expect(await screen.findByLabelText('Votre journée en une phrase')).toBeInTheDocument();
    expect(consent.saved).toEqual([true]);
    expect(consent.value).toBe(true);
  });
  it('enregistrement du consentement impossible : la fonction RESTE éteinte, message, aucun champ', async () => {
    consent.failSave = true;
    open();
    await userEvent.click(await screen.findByRole('button', { name: "J'accepte" }));
    expect(await screen.findByRole('alert')).toHaveTextContent("consentement n'a pas pu être enregistré");
    expect(screen.queryByLabelText('Votre journée en une phrase')).toBeNull();
  });
  it('un ancien réglage de l’appareil (« activé » sans ligne en base) n’est pas un consentement', async () => {
    localStorage.setItem('croncare.consent.p1.day_extraction', '1');
    consent.value = null;
    open();
    expect(await screen.findByRole('region', { name: 'Avant de commencer' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Votre journée en une phrase')).toBeNull();
  });
  it('interrupteur des Paramètres : éteint par défaut ; activer et retirer sont enregistrés en base', async () => {
    render(<VoiceToggle patientId="p1" />);
    const box = await screen.findByRole('checkbox', { name: 'Activer « Dites votre journée »' });
    await waitFor(() => expect(box).toBeEnabled());
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    await waitFor(() => expect(box).toBeChecked());
    await userEvent.click(box);
    await waitFor(() => expect(box).not.toBeChecked());
    expect(consent.saved).toEqual([true, false]);
  });
  it('retrait impossible à enregistrer : le réglage revient à « activé » et l’erreur est dite', async () => {
    consent.value = true;
    render(<VoiceToggle patientId="p1" />);
    const box = await screen.findByRole('checkbox', { name: 'Activer « Dites votre journée »' });
    await waitFor(() => expect(box).toBeChecked());
    consent.failSave = true;
    await userEvent.click(box);
    expect(await screen.findByRole('alert')).toHaveTextContent("consentement n'a pas pu être enregistré");
    expect(box).toBeChecked();
  });
  it('hors connexion : message et saisie à la main, aucun champ', async () => {
    enable();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    open();
    expect(await screen.findByText(/vous êtes hors connexion/i)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('link', { name: 'Saisir à la main' })).toBeInTheDocument();
  });
});

describe('<VoiceScreen /> — proposition', () => {
  it('envoie la phrase, la langue et les prises du jour ; chargement annoncé', async () => {
    enable();
    let release!: (r: ExtractResult) => void;
    extractDay.mockReturnValue(new Promise<ExtractResult>((r) => (release = r)));
    open();
    await propose();
    expect(extractDay).toHaveBeenCalledWith(SENTENCE, 'fr', TODAY);
    expect(screen.getByRole('status')).toHaveTextContent('Je lis votre phrase');
    await act(async () => release({ kind: 'empty' }));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
  it('bouton inactif tant que le champ est vide', async () => {
    enable();
    open();
    expect(await screen.findByRole('button', { name: 'Proposer une saisie' })).toBeDisabled();
  });
  it('chaque valeur est montrée avec les mots de la phrase qui la justifient ; étiquette IA ; RIEN d’enregistré', async () => {
    enable();
    open();
    await propose();
    const form = await screen.findByRole('region', { name: "Vérifiez avant d'enregistrer" });
    expect(within(form).getByLabelText('Douleur')).toHaveValue('5');
    expect(within(form).getByLabelText("Nombre de selles aujourd'hui")).toHaveValue('3');
    expect(form).toHaveTextContent('Douleur 5 sur 10');
    expect(form).toHaveTextContent('trois selles');
    expect(form).toHaveTextContent('celui du matin');
    expect(form).toHaveTextContent('Exemplium · 08:00');
    expect(within(form).getByText('Proposé par une IA')).toBeInTheDocument();
    expect(within(form).queryByLabelText('Humeur')).toBeNull(); // champ non proposé : reste vide
    expect(executeOp).not.toHaveBeenCalled();
  });
  it('confirmer enregistre exactement ce qui est affiché, corrections comprises', async () => {
    enable();
    open();
    await propose();
    const form = await screen.findByRole('region', { name: "Vérifiez avant d'enregistrer" });
    const pain = within(form).getByLabelText('Douleur');
    await userEvent.clear(pain);
    await userEvent.type(pain, '6');
    await userEvent.click(within(form).getByRole('button', { name: 'Enregistrer' }));
    expect(executeOp.mock.calls.map((c) => c[0])).toEqual([
      { kind: 'symptom', pain: 6, stools: 3, notes: null },
      { kind: 'intake', id: 'i-matin', status: 'taken' },
    ]);
    expect(executeOp.mock.calls.every((c) => c[1] === 'p1')).toBe(true); // pour la personne connectée
    expect(await screen.findByText("C'est enregistré.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour au journal' })).toHaveAttribute(
      'href',
      '/patient/journal',
    );
  });
  it('champ retiré : rien n’est enregistré pour lui', async () => {
    enable();
    open();
    await propose();
    await userEvent.click(
      await screen.findByRole('button', { name: "Retirer : Nombre de selles aujourd'hui" }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Retirer : Exemplium · 08:00' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText("C'est enregistré.");
    expect(executeOp.mock.calls.map((c) => c[0])).toEqual([
      { kind: 'symptom', pain: 5, stools: null, notes: null },
    ]);
  });
  it('prise corrigée de « Pris » à « Pas pris »', async () => {
    enable();
    open();
    await propose();
    await userEvent.selectOptions(await screen.findByRole('combobox'), 'skipped');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText("C'est enregistré.");
    expect(executeOp.mock.calls.map((c) => c[0])).toContainEqual({
      kind: 'intake',
      id: 'i-matin',
      status: 'skipped',
    });
  });
  it('valeur hors plage : message, enregistrement impossible', async () => {
    enable();
    open();
    await propose();
    const pain = await screen.findByLabelText('Douleur');
    await userEvent.clear(pain);
    await userEvent.type(pain, '11');
    expect(screen.getByRole('alert')).toHaveTextContent('entier entre 0 et 10');
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  });
  it('la phrase n’arrive dans les notes partagées QUE si la case est cochée', async () => {
    enable();
    open();
    await propose();
    expect(
      await screen.findByRole('checkbox', { name: /notes partagées avec mon équipe/ }),
    ).not.toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText("C'est enregistré.");
    expect((executeOp.mock.calls[0][0] as { notes: string | null }).notes).toBeNull();
  });
  it('case cochée : la phrase est envoyée telle quelle dans les notes', async () => {
    enable();
    open();
    await propose();
    await userEvent.click(await screen.findByRole('checkbox', { name: /notes partagées avec mon équipe/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText("C'est enregistré.");
    expect((executeOp.mock.calls[0][0] as { notes: string | null }).notes).toBe(SENTENCE);
  });
  it('échec en cours d’enregistrement : message ; « Réessayer » reprend sans refaire ce qui est enregistré', async () => {
    enable();
    executeOp.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('boom'));
    open();
    await propose();
    await userEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("n'est pas terminé");
    expect(executeOp).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await screen.findByText("C'est enregistré.");
    expect(executeOp).toHaveBeenCalledTimes(3); // 1 (symptômes) + 1 (échec) + 1 (reprise) : symptômes jamais refaits
    expect(executeOp.mock.calls.map((c) => (c[0] as { kind: string }).kind)).toEqual([
      'symptom',
      'intake',
      'intake',
    ]);
  });
  it('hors connexion au moment d’enregistrer : la saisie confirmée est gardée sur le téléphone, rien n’est envoyé', async () => {
    enable();
    open();
    await propose();
    await screen.findByRole('region', { name: "Vérifiez avant d'enregistrer" });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Gardé sur ce téléphone')).toBeInTheDocument();
    expect(screen.getByText(/pas encore enregistrée/)).toBeInTheDocument();
    expect(executeOp).not.toHaveBeenCalled();
    expect(pending(queueKind('p1')).map((a) => (a.payload as { kind: string }).kind)).toEqual([
      'symptom',
      'intake',
    ]);
    expect(screen.queryByText("C'est enregistré.")).toBeNull(); // jamais « enregistré » à tort
  });
  it('connexion perdue PENDANT l’enregistrement : seul le reste est mis en file, pas ce qui est déjà enregistré', async () => {
    enable();
    open();
    await propose();
    await screen.findByRole('region', { name: "Vérifiez avant d'enregistrer" });
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    executeOp.mockResolvedValueOnce(undefined).mockImplementationOnce(async () => {
      onLine.mockReturnValue(false);
      throw new Error('hors connexion');
    });
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Gardé sur ce téléphone')).toBeInTheDocument();
    expect(executeOp).toHaveBeenCalledTimes(2);
    expect(pending(queueKind('p1')).map((a) => (a.payload as { kind: string }).kind)).toEqual(['intake']);
  });
  it('échec en ligne : rien n’est mis en file (message d’erreur et « Réessayer » comme avant)', async () => {
    enable();
    executeOp.mockRejectedValue(new Error('boom'));
    open();
    await propose();
    await userEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(pending(queueKind('p1'))).toEqual([]);
  });
  it('phrase sans rien d’exploitable : message et saisie à la main, pas d’erreur', async () => {
    enable();
    extractDay.mockResolvedValue({ kind: 'empty' });
    open();
    await propose('Il fait beau');
    expect(await screen.findByText(/Je n'ai rien trouvé à enregistrer/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Saisir à la main' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('échec du modèle, limite atteinte : message clair et saisie à la main, jamais une impasse', async () => {
    enable();
    extractDay.mockResolvedValue({ kind: 'error', reason: 'daily_limit' });
    open();
    await propose();
    expect(await screen.findByRole('alert')).toHaveTextContent('limite de phrases pour aujourd');
    expect(screen.getByRole('link', { name: 'Saisir à la main' })).toBeInTheDocument();
  });
  it('proposition dont toutes les prises sont hors liste : rien à relire', async () => {
    enable();
    extractDay.mockResolvedValue({
      kind: 'proposal',
      remaining: 1,
      fields: { intakes: [{ intake_id: 'inconnue', status: 'taken', evidence: 'x' }] },
    });
    open();
    await propose();
    expect(screen.queryByRole('region', { name: "Vérifiez avant d'enregistrer" })).toBeNull();
  });
  it('« Pourquoi je vois ça ? » : données envoyées, méthode, limites', async () => {
    enable();
    open();
    await propose();
    await userEvent.click(await screen.findByRole('button', { name: 'Pourquoi je vois ça ?' }));
    const why = screen.getByRole('region', { name: 'Pourquoi je vois ça ?' });
    expect(why).toHaveTextContent('journal privé ne sont jamais envoyés');
    expect(why).toHaveTextContent('lire « 15 » pour « cinq »');
  });
  it('arabe : preuve en direction automatique, interface RTL', async () => {
    enable();
    await act(() => i18n.changeLanguage('ar'));
    extractDay.mockResolvedValue({
      kind: 'proposal',
      remaining: 1,
      fields: { pain: { value: 4, evidence: 'ألم 4' } },
    });
    open();
    await userEvent.type(await screen.findByRole('textbox'), 'ألم 4');
    await userEvent.click(screen.getByRole('button', { name: 'اقتراح إدخال' }));
    const q = await screen.findByText('ألم 4', { selector: 'q' });
    expect(q).toHaveAttribute('dir', 'auto');
  });
});
