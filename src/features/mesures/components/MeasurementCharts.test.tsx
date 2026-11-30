import { act, render, screen, within } from '@testing-library/react';
import i18n from '@/i18n';
import { MeasurementCharts, MeasurementChartsSection } from './MeasurementCharts';
import type { Measurement } from '../types';
import type { AsyncState } from '@/lib/useAsync';

const NOW = new Date('2026-11-30T12:00:00Z');
let n = 0;
const m = (over: Partial<Measurement>): Measurement => ({
  id: `m${++n}`,
  kind: 'heart_rate',
  value1: 70,
  value2: null,
  unit: 'bpm',
  measuredAt: '2026-11-29T08:00:00Z',
  source: 'manual',
  ...over,
});
const figure = (name: RegExp | string) => screen.getByRole('figure', { name });

afterEach(async () => {
  await act(() => i18n.changeLanguage('fr'));
});

describe('<MeasurementCharts />', () => {
  it('fréquence cardiaque : une marque par mesure, dernière mesure et source en clair', () => {
    render(
      <MeasurementCharts
        now={NOW}
        rows={[
          m({ value1: 66, measuredAt: '2026-11-10T08:00:00Z', source: 'health_connect' }),
          m({ value1: 72, measuredAt: '2026-11-29T08:30:00Z', source: 'ble' }),
          m({ value1: 80, measuredAt: '2026-11-20T08:00:00Z' }),
        ]}
      />,
    );
    const heart = figure('Fréquence cardiaque');
    expect(heart.querySelectorAll('[data-marker="circle"]')).toHaveLength(3);
    expect(within(heart).getByText(/Dernière mesure/)).toBeInTheDocument();
    expect(heart).toHaveTextContent('72 bpm');
    expect(heart).toHaveTextContent('Bluetooth');
    expect(heart).toHaveTextContent('Une marque par mesure enregistrée');
  });

  it('tableau de valeurs : toutes les mesures, la plus récente d’abord, avec la source de chacune', () => {
    render(
      <MeasurementCharts
        now={NOW}
        rows={[
          m({ value1: 66, measuredAt: '2026-11-10T08:00:00Z', source: 'health_connect' }),
          m({ value1: 72, measuredAt: '2026-11-29T08:30:00Z', source: 'ble' }),
        ]}
      />,
    );
    const table = within(figure('Fréquence cardiaque')).getByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('72 bpm');
    expect(rows[0]).toHaveTextContent('Bluetooth');
    expect(rows[1]).toHaveTextContent('66 bpm');
    expect(rows[1]).toHaveTextContent('Health Connect');
    expect(within(table).getByRole('columnheader', { name: 'Source' })).toBeInTheDocument();
  });

  it('tension : deux courbes distinguables sans la couleur (cercle plein / losange creux, trait / tirets, légende)', () => {
    render(
      <MeasurementCharts
        now={NOW}
        rows={[
          m({ kind: 'blood_pressure', unit: 'mmHg', value1: 120, value2: 80 }),
          m({
            kind: 'blood_pressure',
            unit: 'mmHg',
            value1: 130,
            value2: 85,
            measuredAt: '2026-11-28T08:00:00Z',
          }),
        ]}
      />,
    );
    const bp = figure('Tension artérielle');
    expect(bp.querySelectorAll('[data-marker="circle"]')).toHaveLength(2);
    expect(bp.querySelectorAll('[data-marker="diamond"]')).toHaveLength(2);
    expect(bp.querySelector('[data-line="diamond"] polyline')?.getAttribute('stroke-dasharray')).toBeTruthy();
    expect(bp.querySelector('[data-line="circle"] polyline')?.getAttribute('stroke-dasharray')).toBeNull();
    expect(within(bp).getByText('Systolique (haute)')).toBeInTheDocument();
    expect(within(bp).getByText('Diastolique (basse)')).toBeInTheDocument();
    expect(bp).toHaveTextContent('120/80 mmHg');
  });

  it('glycémie : un graphique par unité, jamais mélangées', () => {
    render(
      <MeasurementCharts
        now={NOW}
        rows={[
          m({ kind: 'blood_glucose', unit: 'mg/dL', value1: 100 }),
          m({ kind: 'blood_glucose', unit: 'mmol/L', value1: 5.6, measuredAt: '2026-11-28T08:00:00Z' }),
        ]}
      />,
    );
    const mg = figure('Glycémie (mg/dL)');
    const mmol = figure('Glycémie (mmol/L)');
    expect(mg.querySelectorAll('[data-marker]')).toHaveLength(1);
    expect(mg).toHaveTextContent('100 mg/dL');
    expect(mg).not.toHaveTextContent('mmol/L');
    expect(mmol).toHaveTextContent('5,6 mmol/L');
    expect(mmol).not.toHaveTextContent('mg/dL');
  });

  it('aucune mesure : trois messages, aucun graphique', () => {
    const { container } = render(<MeasurementCharts now={NOW} rows={[]} />);
    expect(screen.getAllByText('Aucune mesure sur les 30 derniers jours.')).toHaveLength(3);
    expect(container.querySelectorAll('svg[data-testid="series-chart"]')).toHaveLength(0);
    expect(screen.getByRole('figure', { name: 'Glycémie' })).toBeInTheDocument();
  });

  it('mesures hors des 30 jours : ignorées', () => {
    render(<MeasurementCharts now={NOW} rows={[m({ measuredAt: '2026-09-01T08:00:00Z' })]} />);
    expect(screen.getAllByText('Aucune mesure sur les 30 derniers jours.')).toHaveLength(3);
  });

  it('trop de mesures : moyenne par jour, dite clairement, avec le nombre de mesures regroupées', () => {
    const rows = Array.from({ length: 70 }, (_, i) =>
      m({
        value1: 60 + (i % 7),
        measuredAt: new Date(NOW.getTime() - (i % 20) * 86400_000 - (i % 5) * 3600_000).toISOString(),
        source: 'ble',
      }),
    );
    render(<MeasurementCharts now={NOW} rows={rows} />);
    const heart = figure('Fréquence cardiaque');
    expect(heart).toHaveTextContent('Plus de 60 mesures sur la période : moyenne par jour.');
    expect(heart.querySelectorAll('[data-marker]').length).toBeLessThanOrEqual(20);
    expect(within(heart).getAllByText(/moyenne de \d+ mesures/).length).toBeGreaterThan(0);
  });

  it('aucun tracé d’électrocardiogramme, aucune zone ni seuil : seulement des marques et des segments', () => {
    const { container } = render(
      <MeasurementCharts
        now={NOW}
        rows={[m({ value1: 60 }), m({ value1: 150, measuredAt: '2026-11-28T08:00:00Z' })]}
      />,
    );
    const svg = container.querySelector('svg[data-testid="series-chart"]')!;
    expect(svg.querySelectorAll('path, line, text')).toHaveLength(0);
    expect(svg.querySelectorAll('rect:not([data-marker])')).toHaveLength(0);
    expect(svg.querySelectorAll('polyline')).toHaveLength(1);
    // Segments droits entre deux mesures : exactement deux points, pas de courbe lissée.
    expect(svg.querySelector('polyline')?.getAttribute('points')?.split(' ')).toHaveLength(2);
    expect(container.textContent).not.toMatch(/élevé|trop|dangereux|alerte/i);
  });

  it('français : le plus ancien à gauche ; arabe : le plus ancien à droite', async () => {
    const rows = [
      m({ value1: 66, measuredAt: '2026-11-10T08:00:00Z' }),
      m({ value1: 72, measuredAt: '2026-11-29T08:00:00Z' }),
    ];
    const xs = (container: HTMLElement) =>
      [...container.querySelectorAll('[data-marker="circle"]')].map((c) => Number(c.getAttribute('cx')));
    const fr = render(<MeasurementCharts now={NOW} rows={rows} />);
    const [oldFr, newFr] = xs(fr.container).slice(0, 2);
    expect(oldFr).toBeLessThan(newFr);
    fr.unmount();
    await act(() => i18n.changeLanguage('ar'));
    const ar = render(<MeasurementCharts now={NOW} rows={rows} />);
    const [oldAr, newAr] = xs(ar.container).slice(0, 2);
    expect(oldAr).toBeGreaterThan(newAr);
    expect(screen.getAllByText(/القياس|قياس/).length).toBeGreaterThan(0);
  });

  it('une source inconnue s’affiche telle quelle', () => {
    render(<MeasurementCharts now={NOW} rows={[m({ source: 'autre_source' })]} />);
    expect(figure('Fréquence cardiaque')).toHaveTextContent('autre_source');
  });
});

const ok = <T,>(data: T): AsyncState<T> => ({ data, loading: false, error: null, reload: vi.fn() });
let state: AsyncState<Measurement[]>;
const asked: Array<string | undefined> = [];
vi.mock('../hooks', () => ({
  useMeasurementSeries: (id?: string) => {
    asked.push(id);
    return state;
  },
}));

describe('<MeasurementChartsSection />', () => {
  it('titre de section et trois graphiques, pour la personne (sans identifiant) ou un patient affecté', () => {
    state = ok([]);
    render(<MeasurementChartsSection />);
    render(<MeasurementChartsSection patientId="p1" />);
    expect(screen.getAllByRole('heading', { level: 2, name: 'Mesures de santé sur 30 jours' })).toHaveLength(
      2,
    );
    expect(asked).toContain(undefined);
    expect(asked).toContain('p1');
  });
  it('erreur de chargement : message, pas de graphique', () => {
    state = { data: undefined, loading: false, error: new Error('x'), reload: vi.fn() };
    render(<MeasurementChartsSection />);
    expect(screen.queryByRole('figure')).toBeNull();
  });
});
