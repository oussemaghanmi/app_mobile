// Diagnostic de fiabilité (#141) : état lu sur le téléphone, bouton qui ouvre le bon réglage, absent hors Android.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { seriousViolations } from '@/test/axe';
import { ReliabilitySection } from './ReliabilitySection';
import type { ReliabilityStatus } from '../diagnostic';

vi.mock('@capacitor/app', () => ({
  App: { addListener: vi.fn(() => Promise.resolve({ remove: vi.fn() })) },
}));

const status = (over: Partial<ReliabilityStatus> = {}): ReliabilityStatus => ({
  notifications: true,
  exactAlarms: true,
  batteryUnrestricted: true,
  manufacturer: 'Test',
  sdk: 34,
  ...over,
});

describe('ReliabilitySection (#141)', () => {
  it('rien hors Android installé', () => {
    const { container } = render(<ReliabilitySection supported={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('notifications bloquées : message clair et bouton qui ouvre les réglages de notification', async () => {
    const open = vi.fn(() => Promise.resolve());
    render(
      <ReliabilitySection
        supported
        read={() => Promise.resolve(status({ notifications: false }))}
        open={open}
      />,
    );
    expect(await screen.findByText(/Les notifications sont bloquées/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Autoriser les notifications' }));
    expect(open).toHaveBeenCalledWith('notifications');
  });

  it('tout est réglé : aucun bouton', async () => {
    render(<ReliabilitySection supported read={() => Promise.resolve(status())} open={vi.fn()} />);
    expect(await screen.findByText(/n'est pas limitée par l'économie de batterie/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('lecture impossible : message d’erreur', async () => {
    render(<ReliabilitySection supported read={() => Promise.reject(new Error('x'))} open={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Impossible de lire/);
  });

  it('axe : aucune violation sérieuse', async () => {
    const { container } = render(
      <ReliabilitySection
        supported
        read={() => Promise.resolve(status({ exactAlarms: false, batteryUnrestricted: false }))}
        open={vi.fn()}
      />,
    );
    await screen.findByText(/Les alarmes exactes sont refusées/);
    expect(await seriousViolations(container)).toEqual([]);
  });
});
