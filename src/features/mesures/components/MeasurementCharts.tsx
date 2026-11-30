import { useTranslation } from 'react-i18next';
import { AsyncView } from '@/components/AsyncView';
import { LANGUAGES } from '@/i18n';
import { intlLocale } from '@/lib/format';
import { buildSeries, glucoseUnits, MAX_POINTS, WINDOW_DAYS } from '../chart';
import { KNOWN_SOURCES } from '../entry';
import { useMeasurementSeries } from '../hooks';
import type { Measurement } from '../types';
import { MeasurementSeriesChart } from './MeasurementSeriesChart';

/**
 * Les trois graphiques de mesures (#123) : fréquence cardiaque, tension (deux valeurs), glycémie (un graphique PAR unité :
 * mg/dL et mmol/L ne se mélangent jamais sur un même axe). Les 30 derniers jours, vraies valeurs seulement, aucune
 * interprétation (règle 7 de CLAUDE.md). `now` est injectable pour les tests.
 */
export function MeasurementCharts({ rows, now = new Date() }: { rows: Measurement[]; now?: Date }) {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n.language);
  const rtl = LANGUAGES.find((l) => l.code === i18n.language)?.rtl ?? false;
  const sourceLabel = (s: string) => (KNOWN_SOURCES.includes(s) ? t(`measures.sources.${s}`) : s);
  const base = {
    showValues: t('measures.charts.showValues'),
    date: t('measures.charts.date'),
    value: t('measures.charts.value'),
    source: t('measures.charts.source'),
    noData: t('measures.charts.noData', { days: WINDOW_DAYS }),
    latest: t('measures.charts.latest'),
    averageOf: (count: number) => t('measures.charts.averageOf', { count }),
    severalSources: t('measures.charts.severalSources'),
  };
  const captionOf = (aggregated: boolean) =>
    aggregated ? t('measures.charts.perDay', { count: MAX_POINTS }) : t('measures.charts.perMeasure');
  const common = { rtl, locale, sourceLabel };

  const heart = buildSeries(rows, 'heart_rate', now);
  const pressure = buildSeries(rows, 'blood_pressure', now);
  // Une unité sans mesure dans la fenêtre n'a pas de graphique ; sans aucune mesure de glycémie : un seul état vide.
  const units = glucoseUnits(rows).filter(
    (unit) => buildSeries(rows, 'blood_glucose', now, { unit }).points.length > 0,
  );

  return (
    <div className="flex flex-col gap-4">
      <MeasurementSeriesChart
        {...common}
        title={t('measures.types.heart_rate')}
        series={heart}
        unit="bpm"
        labels={{ ...base, caption: captionOf(heart.aggregated) }}
      />
      <MeasurementSeriesChart
        {...common}
        title={t('measures.types.blood_pressure')}
        series={pressure}
        unit="mmHg"
        labels={{
          ...base,
          caption: captionOf(pressure.aggregated),
          pairNames: [t('measures.charts.systolic'), t('measures.charts.diastolic')],
        }}
      />
      {units.length === 0 ? (
        <MeasurementSeriesChart
          {...common}
          title={t('measures.types.blood_glucose')}
          series={buildSeries(rows, 'blood_glucose', now, { unit: '' })}
          unit=""
          labels={{ ...base, caption: captionOf(false) }}
        />
      ) : (
        units.map((unit) => {
          const s = buildSeries(rows, 'blood_glucose', now, { unit });
          return (
            <MeasurementSeriesChart
              key={unit}
              {...common}
              title={`${t('measures.types.blood_glucose')} (${unit})`}
              series={s}
              unit={unit}
              labels={{ ...base, caption: captionOf(s.aggregated) }}
            />
          );
        })
      )}
      <p className="text-xs text-ink/70">{t('measures.charts.note')}</p>
    </div>
  );
}

/** Version branchée sur les données : les siennes (sans identifiant) ou celles d'un patient affecté (soignant). */
export function MeasurementChartsSection({ patientId }: { patientId?: string }) {
  const { t } = useTranslation();
  const state = useMeasurementSeries(patientId);
  return (
    <section aria-labelledby="measure-charts" className="flex flex-col gap-3">
      <h2 id="measure-charts" className="text-lg">
        {t('measures.charts.heading')}
      </h2>
      <AsyncView state={state}>{(rows) => <MeasurementCharts rows={rows} />}</AsyncView>
    </section>
  );
}
