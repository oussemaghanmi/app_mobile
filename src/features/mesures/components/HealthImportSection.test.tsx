// Import Health Connect (#124) : information avant autorisation, seuls les types choisis demandés, arrêt confirmé.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { seriousViolations } from '@/test/axe';
import { HealthImportSection } from './HealthImportSection';
import { readImportSettings, type HealthStoreAdapter } from '../healthImport';

const adapter = (opts: { available?: boolean; grant?: string[] } = {}) =>
  ({
    source: 'health_connect',
    status: vi.fn(async () => ({ available: opts.available ?? true, granted: [] as string[] })),
    requestAccess: vi.fn(async () => ({ available: true, granted: opts.grant ?? [] })),
    readSince: vi.fn(async () => []),
    openSettings: vi.fn(async () => undefined),
  }) satisfies HealthStoreAdapter;

describe('HealthImportSection (#124)', () => {
  beforeEach(() => localStorage.clear());

  it('rien hors Android installé', () => {
    const { container } = render(<HealthImportSection supported={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('information avant toute autorisation ; seuls les types cochés sont demandés', async () => {
    const a = adapter({ grant: ['heart_rate'] });
    const sync = vi.fn(async () => ({ imported: 2, unknownType: 0, invalid: 1, duplicates: 0 }));
    render(<HealthImportSection supported adapter={a} sync={sync} />);
    await userEvent.click(await screen.findByRole('button', { name: "Configurer l'import" }));
    expect(a.requestAccess).not.toHaveBeenCalled();
    expect(screen.getByText(/jamais vos proches/)).toBeInTheDocument();
    expect(screen.getByText(/jamais en arrière-plan/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Glycémie' })); // décoché
    await userEvent.click(screen.getByRole('button', { name: "J'ai compris, autoriser la lecture" }));
    expect(a.requestAccess).toHaveBeenCalledWith(['heart_rate', 'blood_pressure']);
    expect(await screen.findByText('2 mesure(s) importée(s), 1 ignorée(s).')).toBeInTheDocument();
    expect(readImportSettings()).toMatchObject({ enabled: true, types: ['heart_rate', 'blood_pressure'] });
  });

  it('aucune autorisation accordée : message clair, rien d’activé', async () => {
    const a = adapter({ grant: [] });
    const sync = vi.fn();
    render(<HealthImportSection supported adapter={a} sync={sync} />);
    await userEvent.click(await screen.findByRole('button', { name: "Configurer l'import" }));
    await userEvent.click(screen.getByRole('button', { name: "J'ai compris, autoriser la lecture" }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Aucune autorisation/);
    expect(sync).not.toHaveBeenCalled();
    expect(readImportSettings().enabled).toBe(false);
  });

  it('Android 13 ou plus ancien : indisponible, dit simplement', async () => {
    render(<HealthImportSection supported adapter={adapter({ available: false })} />);
    expect(await screen.findByText(/Android 14 ou plus récent nécessaire/)).toBeInTheDocument();
  });

  it('arrêt seulement après confirmation, puis ouverture de Health Connect pour retirer les autorisations', async () => {
    localStorage.setItem(
      'croncare.healthImport',
      JSON.stringify({ enabled: true, types: ['heart_rate'], lastSync: null }),
    );
    const a = adapter();
    render(<HealthImportSection supported adapter={a} />);
    await userEvent.click(await screen.findByRole('button', { name: "Arrêter l'import" }));
    expect(a.openSettings).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(
      Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === "Arrêter l'import")!,
    );
    expect(readImportSettings().enabled).toBe(false);
    expect(a.openSettings).toHaveBeenCalled();
  });

  it('Apple Santé : titre propre, et aide quand rien n’est lu (jamais « pas de mesure »)', async () => {
    const a = { ...adapter({ grant: ['heart_rate'] }), source: 'health_kit' as const };
    const sync = vi.fn(async () => ({ imported: 0, unknownType: 0, invalid: 0, duplicates: 0 }));
    render(<HealthImportSection supported adapter={a} sync={sync} />);
    expect(await screen.findByRole('heading', { name: 'Importer depuis Apple Santé' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: "Configurer l'import" }));
    await userEvent.click(screen.getByRole('button', { name: "J'ai compris, autoriser la lecture" }));
    expect(
      await screen.findByText(/Santé → Accès aux données que CrohnCare est autorisée/),
    ).toBeInTheDocument();
  });

  it('axe : aucune violation sérieuse', async () => {
    const { container } = render(<HealthImportSection supported adapter={adapter()} />);
    await userEvent.click(await screen.findByRole('button', { name: "Configurer l'import" }));
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('autorisation retirée dans Health Connect : le dit, sans rien désactiver à la place de la personne', async () => {
    localStorage.setItem(
      'croncare.healthImport',
      JSON.stringify({ enabled: true, types: ['heart_rate', 'blood_glucose'], lastSync: null }),
    );
    const a = adapter();
    a.status.mockResolvedValue({ available: true, granted: ['heart_rate'] });
    render(<HealthImportSection supported adapter={a} sync={vi.fn()} />);
    expect(
      await screen.findByText(/Certaines autorisations ont été retirées : Glycémie/),
    ).toBeInTheDocument();
    expect(readImportSettings().enabled).toBe(true);
  });

  it('toutes les autorisations accordées : pas d’avertissement', async () => {
    localStorage.setItem(
      'croncare.healthImport',
      JSON.stringify({ enabled: true, types: ['heart_rate'], lastSync: null }),
    );
    const a = adapter();
    a.status.mockResolvedValue({ available: true, granted: ['heart_rate'] });
    render(<HealthImportSection supported adapter={a} sync={vi.fn()} />);
    await screen.findByText(/Import actif/);
    expect(screen.queryByText(/autorisations ont été retirées/)).toBeNull();
  });
});
