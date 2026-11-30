// Surveillance des zones (#119) : information AVANT toute demande d'autorisation, refus expliqués, arrêt confirmé.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { seriousViolations } from '@/test/axe';
import { ZoneMonitoringSection } from './ZoneMonitoringSection';
import type { ZoneMonitorPlugin } from '../native';

vi.mock('@capacitor/app', () => ({
  App: { addListener: vi.fn(() => Promise.resolve({ remove: vi.fn() })) },
}));

const plugin = (configured = false, zones = 0) =>
  ({
    status: vi.fn(async () => ({ configured, zones, foreground: false, background: false })),
  }) as unknown as ZoneMonitorPlugin;

describe('ZoneMonitoringSection (#119)', () => {
  it('rien hors Android installé', () => {
    const { container } = render(<ZoneMonitoringSection patientId="p1" supported={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('écran d’information avant toute autorisation, puis démarrage après accord', async () => {
    const start = vi.fn(async () => 'started' as const);
    render(<ZoneMonitoringSection patientId="p1" supported plugin={plugin()} start={start} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Activer la surveillance' }));
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByText(/sans votre position/)).toBeInTheDocument();
    expect(screen.getByText(/Toujours autoriser/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: "J'ai compris, activer" }));
    expect(start).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ exitTitle: 'Sortie de zone détectée' }),
    );
  });

  it('« Toujours » refusé : explication claire', async () => {
    const start = vi.fn(async () => 'background_denied' as const);
    render(<ZoneMonitoringSection patientId="p1" supported plugin={plugin()} start={start} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Activer la surveillance' }));
    await userEvent.click(screen.getByRole('button', { name: "J'ai compris, activer" }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/n'a pas été choisi/);
  });

  it('active : arrêt seulement après confirmation', async () => {
    const stop = vi.fn(async () => undefined);
    render(<ZoneMonitoringSection patientId="p1" supported plugin={plugin(true, 2)} stop={stop} />);
    expect(await screen.findByText(/2 zone\(s\) surveillée\(s\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Arrêter la surveillance' }));
    expect(stop).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(
      Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'Arrêter la surveillance')!,
    );
    expect(stop).toHaveBeenCalled();
  });

  it('axe : aucune violation sérieuse', async () => {
    const { container } = render(<ZoneMonitoringSection patientId="p1" supported plugin={plugin()} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Activer la surveillance' }));
    expect(await seriousViolations(container)).toEqual([]);
  });
});
