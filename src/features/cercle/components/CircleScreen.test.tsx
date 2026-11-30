// Cercle de soins (#117) : liste, invitation (code montré une fois), rejoindre, retirer/quitter avec confirmation.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import CircleScreen from './CircleScreen';
import * as api from '../api';
import type { CircleLink } from '../types';

vi.mock('../api', () => ({
  listCircle: vi.fn(),
  listPendingInvitations: vi.fn(),
  createInvitation: vi.fn(),
  cancelInvitation: vi.fn(),
  joinCircle: vi.fn(),
  revokeMember: vi.fn(),
  leaveCircle: vi.fn(),
}));

const link = (o: Partial<CircleLink>): CircleLink => ({
  circleId: 'c1',
  iAmPatient: true,
  otherId: 'u1',
  firstName: 'Sami',
  lastName: 'Ben Ali',
  status: 'accepted',
  receivesAlerts: true,
  ...o,
});

const show = () => render(<CircleScreen />, { wrapper: MemoryRouter });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listCircle).mockResolvedValue([]);
  vi.mocked(api.listPendingInvitations).mockResolvedValue([]);
});

describe('<CircleScreen />', () => {
  it('liste mes proches et les personnes que je suis, sans les liens révoqués côté « je suis »', async () => {
    vi.mocked(api.listCircle).mockResolvedValue([
      link({}),
      link({ circleId: 'c2', iAmPatient: false, firstName: 'Leila', lastName: 'T' }),
      link({ circleId: 'c3', iAmPatient: false, firstName: 'Ancien', lastName: 'X', status: 'revoked' }),
    ]);
    show();
    expect(await screen.findByText('Sami Ben Ali')).toBeInTheDocument();
    expect(screen.getByText('Leila T')).toBeInTheDocument();
    expect(screen.queryByText('Ancien X')).not.toBeInTheDocument();
  });

  it('créer un code : le code est affiché avec sa consigne', async () => {
    vi.mocked(api.createInvitation).mockResolvedValue({ code: 'ABCDE23456' });
    show();
    await userEvent.click(await screen.findByRole('button', { name: "Créer un code d'invitation" }));
    expect(await screen.findByTestId('invite-code')).toHaveTextContent('ABCDE23456');
    expect(api.createInvitation).toHaveBeenCalledWith(true);
    expect(screen.getByText(/ne s'affiche qu'une seule fois/)).toBeInTheDocument();
  });

  it('trop d’invitations : message d’erreur, pas de code', async () => {
    vi.mocked(api.createInvitation).mockResolvedValue('too_many');
    show();
    await userEvent.click(await screen.findByRole('button', { name: "Créer un code d'invitation" }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Trop d'invitations en attente");
    expect(screen.queryByTestId('invite-code')).not.toBeInTheDocument();
  });

  it('retirer un proche : annuler ne change rien, confirmer appelle revokeMember', async () => {
    vi.mocked(api.listCircle).mockResolvedValue([link({})]);
    show();
    const open = await screen.findByRole('button', { name: 'Retirer Sami Ben Ali de mon cercle' });
    await userEvent.click(open);
    let dialog = screen.getByRole('alertdialog', { name: 'Retirer Sami Ben Ali ?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(api.revokeMember).not.toHaveBeenCalled();

    await userEvent.click(open);
    dialog = screen.getByRole('alertdialog', { name: 'Retirer Sami Ben Ali ?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Retirer' }));
    expect(api.revokeMember).toHaveBeenCalledWith('c1');
  });

  it('quitter le cercle d’un patient : confirmation puis leaveCircle', async () => {
    vi.mocked(api.listCircle).mockResolvedValue([link({ circleId: 'c2', iAmPatient: false })]);
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Quitter le cercle de Sami Ben Ali' }));
    const dialog = screen.getByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Quitter' }));
    expect(api.leaveCircle).toHaveBeenCalledWith('c2');
  });

  it('propose une zone à une personne que je suis (lien vers l’écran de proposition)', async () => {
    vi.mocked(api.listCircle).mockResolvedValue([
      link({ circleId: 'c2', iAmPatient: false, otherId: 'u9', firstName: 'Leila', lastName: 'T' }),
    ]);
    show();
    expect(await screen.findByRole('link', { name: 'Proposer une zone à Leila T' })).toHaveAttribute(
      'href',
      '/patient/zones/propose/u9',
    );
  });

  it('annuler une invitation en attente demande confirmation', async () => {
    vi.mocked(api.listPendingInvitations).mockResolvedValue([
      { id: 'i1', receivesAlerts: true, expiresAt: '2026-12-01T10:00:00Z' },
    ]);
    show();
    await userEvent.click(await screen.findByRole('button', { name: "Annuler l'invitation" }));
    const dialog = screen.getByRole('alertdialog', { name: 'Annuler cette invitation ?' });
    await userEvent.click(within(dialog).getByRole('button', { name: "Annuler l'invitation" }));
    expect(api.cancelInvitation).toHaveBeenCalledWith('i1');
  });

  it.each([
    ['invalid', "Ce code n'est pas valide"],
    ['own_circle', 'propre cercle'],
  ] as const)('rejoindre avec résultat « %s » : message explicite', async (result, text) => {
    vi.mocked(api.joinCircle).mockResolvedValue(result);
    show();
    await userEvent.type(await screen.findByLabelText("Code d'invitation", { selector: 'input' }), 'abc');
    await userEvent.click(screen.getByRole('button', { name: 'Rejoindre' }));
    expect(api.joinCircle).toHaveBeenCalledWith('abc');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('rejoindre réussi : confirmation et liste rechargée', async () => {
    vi.mocked(api.joinCircle).mockResolvedValue('joined');
    show();
    await userEvent.type(
      await screen.findByLabelText("Code d'invitation", { selector: 'input' }),
      'ABCDE23456',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Rejoindre' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Vous avez rejoint un cercle.');
    expect(api.listCircle).toHaveBeenCalledTimes(2);
  });
});
