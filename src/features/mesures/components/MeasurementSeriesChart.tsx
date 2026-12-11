import { useId } from 'react';
import { TIME_24H } from '@/lib/format';
import type { Series, SeriesPoint } from '../chart';
import { scaleOf } from '../chart';

export interface SeriesLabels {
  /** « Voir les valeurs » */
  showValues: string;
  date: string;
  value: string;
  source: string;
  noData: string;
  /** « Une marque par mesure enregistrée. » ou « Moyenne par jour… » (déjà traduit) */
  caption: string;
  /** « Dernière mesure : » (déjà traduit, sans la valeur) */
  latest: string;
  /** Noms des deux valeurs de la tension, dans l'ordre : [haute, basse] ; absent pour une valeur unique. */
  pairNames?: [string, string];
  /** Texte d'une moyenne de {{count}} mesures */
  averageOf: (count: number) => string;
  severalSources: string;
}

interface Props {
  title: string;
  series: Series;
  unit: string;
  rtl: boolean;
  locale: string;
  sourceLabel: (source: string) => string;
  labels: SeriesLabels;
}

const W = 300;
const H = 130;
const PAD = { top: 8, bottom: 8, side: 6 };

/** Chaque ligne du graphique : valeur 1 (cercle plein, trait continu), valeur 2 de la tension (losange creux, tirets). */
interface Line {
  name: string | null;
  marker: 'circle' | 'diamond';
  dashed: boolean;
  colorClass: string;
  values: { t: number; v: number; id: string }[];
}

const linesOf = (points: SeriesPoint[], names?: [string, string]): Line[] => {
  const first: Line = {
    name: names?.[0] ?? null,
    marker: 'circle',
    dashed: false,
    colorClass: 'text-sage-dark',
    values: points.map((p) => ({ t: p.t, v: p.v1, id: p.id })),
  };
  if (!names) return [first];
  return [
    first,
    {
      name: names[1],
      marker: 'diamond',
      dashed: true,
      colorClass: 'text-terracotta-dark',
      values: points.filter((p) => p.v2 !== null).map((p) => ({ t: p.t, v: p.v2 as number, id: p.id })),
    },
  ];
};

/**
 * Courbe de VRAIES mesures (#123), sans bibliothèque : une marque par mesure reçue, segments droits entre mesures
 * consécutives (jamais un tracé continu inventé, jamais une forme d'électrocardiogramme), aucune zone « normale », aucun
 * seuil, aucune couleur de gravité. Les deux valeurs de la tension se distinguent par la FORME (cercle plein / losange
 * creux), le trait (continu / tirets) et la légende, pas par la couleur seule. L'axe du temps se lit de droite à gauche en
 * RTL (le plus ancien à droite). Accessible : <figure> légendée, dernière mesure en clair, tableau de toutes les valeurs
 * (avec leur source) dans un bloc « Voir les valeurs » ; le dessin est décoratif.
 */
export function MeasurementSeriesChart({ title, series, unit, rtl, locale, sourceLabel, labels }: Props) {
  const titleId = useId();
  const { points, start, end } = series;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  const dayTime = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', ...TIME_24H });
  const show = (p: SeriesPoint) =>
    `${number.format(p.v1)}${p.v2 !== null ? `/${number.format(p.v2)}` : ''} ${unit}`;
  // Une moyenne par jour dit combien de mesures elle regroupe, et de quelles sources.
  const sourceOf = (p: SeriesPoint) =>
    [
      p.source === 'several' ? labels.severalSources : sourceLabel(p.source),
      p.count && p.count > 1 ? labels.averageOf(p.count) : null,
    ]
      .filter(Boolean)
      .join(' · ');

  if (points.length === 0)
    return (
      <figure className="card m-0" aria-labelledby={titleId}>
        <figcaption id={titleId} className="font-serif text-lg">
          {title}
        </figcaption>
        <p className="mt-2 text-sm text-ink/70">{labels.noData}</p>
      </figure>
    );

  const lines = linesOf(points, labels.pairNames);
  const all = lines.flatMap((l) => l.values.map((v) => v.v));
  const scale = scaleOf(all);
  const span = Math.max(1, end - start);
  const x = (t: number) => {
    const f = (t - start) / span;
    return PAD.side + (rtl ? 1 - f : f) * (W - 2 * PAD.side);
  };
  const y = (v: number) =>
    PAD.top + (1 - (v - scale.min) / (scale.max - scale.min)) * (H - PAD.top - PAD.bottom);
  const latest = points[points.length - 1];
  const rows = [...points].reverse();

  return (
    <figure className="card m-0" aria-labelledby={titleId}>
      <figcaption id={titleId} className="font-serif text-lg">
        {title}
      </figcaption>
      <p className="mt-1">
        <span className="text-sm text-ink/70">{labels.latest} </span>
        <bdi dir="ltr" className="font-medium">
          {show(latest)}
        </bdi>
        <span className="text-sm text-ink/70">
          {' · '}
          {dayTime.format(new Date(latest.t))}
          {' · '}
          {sourceOf(latest)}
        </span>
      </p>

      {labels.pairNames && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-hidden>
          {lines.map((l) => (
            <li key={l.name} className="flex items-center gap-1.5">
              <svg width="22" height="12" viewBox="0 0 22 12" className={l.colorClass}>
                <line
                  x1="0"
                  x2="22"
                  y1="6"
                  y2="6"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeDasharray={l.dashed ? '4 3' : undefined}
                />
                <Marker kind={l.marker} cx={11} cy={6} legend />
              </svg>
              {l.name}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex items-stretch gap-2" aria-hidden>
        <div className="flex flex-col justify-between text-xs text-ink/70 tabular-nums">
          <bdi dir="ltr">{number.format(Math.round(scale.max))}</bdi>
          <bdi dir="ltr">{number.format(Math.round(scale.min))}</bdi>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-32 flex-1 overflow-visible border-b border-s border-ink/30"
          preserveAspectRatio="none"
          data-testid="series-chart"
        >
          {lines.map((l) => (
            <g key={l.name ?? 'main'} className={l.colorClass} data-line={l.marker}>
              {l.values.length > 1 && (
                <polyline
                  points={l.values.map((v) => `${x(v.t)},${y(v.v)}`).join(' ')}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.55"
                  strokeWidth="1.5"
                  strokeDasharray={l.dashed ? '4 3' : undefined}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {l.values.map((v) => (
                <Marker key={v.id} kind={l.marker} cx={x(v.t)} cy={y(v.v)} />
              ))}
            </g>
          ))}
        </svg>
      </div>
      <div className="mt-1 flex justify-between ps-8 text-xs text-ink/70" aria-hidden>
        <span>{day.format(new Date(start))}</span>
        <span>{day.format(new Date(end))}</span>
      </div>
      <p className="mt-1 text-xs text-ink/70">{labels.caption}</p>

      <details className="mt-2">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-sage-dark">
          {labels.showValues}
        </summary>
        <div className="overflow-x-auto">
          <table className="w-full text-start text-sm">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr className="text-ink/70">
                <th scope="col" className="py-1 pe-2 text-start font-normal">
                  {labels.date}
                </th>
                <th scope="col" className="py-1 pe-2 text-start font-normal">
                  {labels.value}
                </th>
                <th scope="col" className="py-1 text-start font-normal">
                  {labels.source}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="border-t border-ink/10">
                  <td className="py-1 pe-2">{dayTime.format(new Date(p.t))}</td>
                  <td className="py-1 pe-2">
                    <bdi dir="ltr">{show(p)}</bdi>
                  </td>
                  <td className="py-1">{sourceOf(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** `legend` : marque de la légende, pas une mesure (pas de `data-marker`). */
function Marker({
  kind,
  cx,
  cy,
  legend = false,
}: {
  kind: 'circle' | 'diamond';
  cx: number;
  cy: number;
  legend?: boolean;
}) {
  return kind === 'circle' ? (
    <circle cx={cx} cy={cy} r="3" fill="currentColor" data-marker={legend ? undefined : 'circle'} />
  ) : (
    <rect
      x={cx - 2.6}
      y={cy - 2.6}
      width="5.2"
      height="5.2"
      transform={`rotate(45 ${cx} ${cy})`}
      fill="white"
      stroke="currentColor"
      strokeWidth="1.5"
      data-marker={legend ? undefined : 'diamond'}
    />
  );
}
