import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import AddDeviceWizard from './AddDeviceWizard';
import * as api from '../api';

const platform = vi.hoisted(() => ({ native: true }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => platform.native } }));
vi.mock('../api', () => ({ registerDevice: vi.fn(), createCustomType: vi.fn() }));

const show = () =>
  render(
    <MemoryRouter>
      <AddDeviceWizard />
    </MemoryRouter>,
  );
const way = (name: RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  vi.resetAllMocks();
  platform.native = true;
  vi.mocked(api.registerDevice).mockResolvedValue('dev-1');
  vi.mocked(api.createCustomType).mockResolvedValue(undefined);
});

describe('<AddDeviceWizard /> — choix du moyen', () => {
  it('pose la question et propose les cinq moyens (application native)', () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: 'Ajouter un appareil' })).toBeInTheDocument();
    expect(screen.getByText('Comment votre appareil donne-t-il ses mesures ?')).toBeInTheDocument();
    for (const name of [
      /Appareil avec Bluetooth/,
      /Appareil avec écran seulement/,
      /Fichier exporté/,
      /à la main/,
    ])
      expect(way(name)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /code QR/ })).toBeInTheDocument();
  });

  it('les moyens qui n’existent pas encore le disent en toutes lettres, pas seulement par un style', () => {
    show();
    for (const name of [/Appareil avec Bluetooth/, /Appareil avec écran seulement/, /Fichier exporté/])
      expect(way(name)).toHaveTextContent('Bientôt disponible');
    expect(screen.getByRole('link', { name: /code QR/ })).not.toHaveTextContent('Bientôt disponible');
    expect(way(/à la main/)).not.toHaveTextContent('Bientôt disponible');
  });

  it.each([/Appareil avec Bluetooth/, /Appareil avec écran seulement/, /Fichier exporté/])(
    'un moyen pas encore disponible (%s) : message clair, pas d’erreur, repli vers la saisie à la main',
    async (name) => {
      show();
      await userEvent.click(way(name));
      expect(screen.getByRole('heading', { name: 'Pas encore disponible' })).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(api.registerDevice).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('button', { name: 'Saisir à la main' }));
      expect(screen.getByLabelText("Nom de l'appareil")).toBeInTheDocument();
    },
  );

  it('« Retour » ramène au choix', async () => {
    show();
    await userEvent.click(way(/Appareil avec Bluetooth/));
    await userEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(screen.getByText('Comment votre appareil donne-t-il ses mesures ?')).toBeInTheDocument();
  });

  it('code QR : mène à l’écran de scan qui existe déjà', () => {
    show();
    expect(screen.getByRole('link', { name: /code QR/ })).toHaveAttribute('href', '/patient/devices/scan');
  });

  it('version web : ni Bluetooth ni photo de l’écran, et la note le dit', () => {
    platform.native = false;
    show();
    expect(screen.queryByRole('button', { name: /Appareil avec Bluetooth/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Appareil avec écran seulement/ })).not.toBeInTheDocument();
    expect(way(/Fichier exporté/)).toBeInTheDocument();
    expect(way(/à la main/)).toBeInTheDocument();
    expect(screen.getByText(/Dans la version web/)).toBeInTheDocument();
  });

  it('application native : pas de note « version web »', () => {
    show();
    expect(screen.queryByText(/Dans la version web/)).not.toBeInTheDocument();
  });
});

describe('<AddDeviceWizard /> — saisie à la main', () => {
  const openManual = async () => {
    show();
    await userEvent.click(way(/à la main/));
  };
  const save = () => userEvent.click(screen.getByRole('button', { name: "Ajouter l'appareil" }));

  it('nom obligatoire : rien n’est envoyé, message accessible', async () => {
    await openManual();
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent("Donnez un nom à l'appareil.");
    expect(screen.getByLabelText("Nom de l'appareil")).toHaveAttribute('aria-invalid', 'true');
    expect(api.registerDevice).not.toHaveBeenCalled();
  });

  it('enregistre l’appareil (nom nettoyé) puis propose de saisir une mesure', async () => {
    await openManual();
    await userEvent.type(screen.getByLabelText("Nom de l'appareil"), '  Tensiomètre du salon ');
    await save();
    expect(api.registerDevice).toHaveBeenCalledWith('Tensiomètre du salon');
    expect(api.createCustomType).not.toHaveBeenCalled();
    expect(await screen.findByRole('heading', { name: 'Appareil ajouté' })).toBeInTheDocument();
    expect(screen.getByText(/« Tensiomètre du salon » est dans votre liste/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Saisir une mesure' })).toHaveAttribute(
      'href',
      '/patient/measurements',
    );
  });

  it('type personnalisé : nom et unité requis avant tout enregistrement', async () => {
    await openManual();
    await userEvent.type(screen.getByLabelText("Nom de l'appareil"), 'Capteur');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mon appareil mesure autre chose' }));
    await save();
    expect(await screen.findByText('Donnez un nom au type de mesure.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Nom du type de mesure'), 'Hydratation');
    await save();
    expect(await screen.findByText("Indiquez l'unité.")).toBeInTheDocument();
    expect(api.registerDevice).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Unité'), 'ml');
    await save();
    expect(api.registerDevice).toHaveBeenCalledWith('Capteur');
    expect(api.createCustomType).toHaveBeenCalledWith({ label: 'Hydratation', unit: 'ml' });
    expect(await screen.findByText('Type de mesure « Hydratation » créé.')).toBeInTheDocument();
  });

  it('l’appareil est ajouté mais le type échoue : message précis, pas d’échec global', async () => {
    vi.mocked(api.createCustomType).mockRejectedValue(new Error('boom'));
    await openManual();
    await userEvent.type(screen.getByLabelText("Nom de l'appareil"), 'Capteur');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mon appareil mesure autre chose' }));
    await userEvent.type(screen.getByLabelText('Nom du type de mesure'), 'Hydratation');
    await userEvent.type(screen.getByLabelText('Unité'), 'ml');
    await save();
    expect(await screen.findByRole('heading', { name: 'Appareil ajouté' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent("le type de mesure n'a pas pu être créé");
  });

  it('refus de la base pour l’appareil : message d’erreur, on reste sur le formulaire, aucun type créé', async () => {
    vi.mocked(api.registerDevice).mockRejectedValue(new Error('boom'));
    await openManual();
    await userEvent.type(screen.getByLabelText("Nom de l'appareil"), 'Capteur');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mon appareil mesure autre chose' }));
    await userEvent.type(screen.getByLabelText('Nom du type de mesure'), 'Hydratation');
    await userEvent.type(screen.getByLabelText('Unité'), 'ml');
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent("L'appareil n'a pas pu être ajouté");
    expect(api.createCustomType).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Nom de l'appareil")).toBeInTheDocument();
  });

  it('nom trop long refusé', async () => {
    await openManual();
    await userEvent.type(screen.getByLabelText("Nom de l'appareil"), 'x'.repeat(81));
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent('trop long');
    expect(api.registerDevice).not.toHaveBeenCalled();
  });
});

describe('<AddDeviceWizard /> — aide', () => {
  it('« Je ne sais pas comment connecter mon appareil » ouvre une aide en langage simple, depuis chaque étape', async () => {
    show();
    const help = screen.getByRole('button', { name: 'Je ne sais pas comment connecter mon appareil' });
    expect(help).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(help);
    expect(help).toHaveAttribute('aria-expanded', 'true');
    const region = screen.getByRole('region', { name: 'Comment choisir ?' });
    expect(region).toHaveTextContent('Dans le doute');
    await userEvent.click(way(/à la main/));
    expect(
      screen.getByRole('button', { name: 'Je ne sais pas comment connecter mon appareil' }),
    ).toBeInTheDocument();
  });

  it('aucune interprétation de valeur ni conseil médical dans l’assistant', () => {
    show();
    expect(document.body.textContent).not.toMatch(/normal|élevé|danger|grave|diagnostic/i);
  });
});
