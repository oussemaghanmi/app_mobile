import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AsyncView } from '@/components/AsyncView';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { MedicalNotice } from '@/components/ui/MedicalNotice';
import { intlLocale } from '@/lib/format';
import * as api from '../api';
import { typeLabelKey } from '../entry';
import { useMeasurements, useTypes } from '../hooks';
import type { Measurement, MeasurementType } from '../types';
import { MeasurementForm } from './MeasurementForm';

const KNOWN_SOURCES = [
  'manual',
  'health_connect',
  'health_kit',
  'ble',
  'screen_scan',
  'file_import',
  'cloud_vendor',
];

/**
 * Mes mesures de santé (#122) : saisie manuelle et liste. Les valeurs sont affichées avec l'unité saisie, sans conversion
 * ni interprétation (« normal », « élevé »), sans couleur de gravité : contenu médical, règle 7 de CLAUDE.md.
 */
export default function MeasurementsScreen() {
  const { t, i18n } = useTranslation();
  const types = useTypes();
  const list = useMeasurements();
  const [pending, setPending] = useState<Measurement | null>(null);
  const [error, setError] = useState(false);
  const locale = intlLocale(i18n.language);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  const when = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  const typeName = (kind: string, all: MeasurementType[]) => {
    const ty = all.find((x) => x.code === kind);
    const l = ty ? typeLabelKey(ty) : { text: kind };
    return 'key' in l ? t(l.key) : l.text;
  };
  const display = (m: Measurement) =>
    `${number.format(m.value1)}${m.value2 !== null ? `/${number.format(m.value2)}` : ''} ${m.unit}`;
  const source = (s: string) => (KNOWN_SOURCES.includes(s) ? t(`measures.sources.${s}`) : s);

  const confirm = async () => {
    if (!pending) return;
    const target = pending;
    setPending(null);
    setError(false);
    try {
      await api.deleteMeasurement(target.id);
      list.reload();
    } catch {
      setError(true);
    }
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader
        title={t('measures.title')}
        subtitle={t('measures.subtitle')}
        backTo="/patient/tracking"
      />
      <MedicalNotice />
      <p className="text-sm text-ink/80">{t('measures.note')}</p>

      <Link
        to="/patient/devices/new"
        className="flex min-h-11 items-center self-start rounded-full border border-sage px-4 text-sm font-medium text-sage-dark"
      >
        {t('devices.wizard.link')}
      </Link>

      <AsyncView state={types}>{(all) => <MeasurementForm types={all} onSaved={list.reload} />}</AsyncView>

      <section aria-labelledby="measure-recent" className="flex flex-col gap-2">
        <h2 id="measure-recent">{t('measures.recent')}</h2>
        {error && (
          <p role="alert" className="text-sm text-terracotta-dark">
            {t('common.error')}
          </p>
        )}
        <AsyncView state={list} isEmpty={(d) => d.length === 0} empty={t('measures.empty')}>
          {(items) => (
            <ul aria-label={t('measures.recent')} className="flex flex-col gap-2">
              {items.map((m) => (
                <li key={m.id} className="card flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">{typeName(m.kind, types.data ?? [])}</p>
                    <p className="text-lg">
                      <bdi dir="ltr">{display(m)}</bdi>
                    </p>
                    <p className="text-sm text-ink/70">{when.format(new Date(m.measuredAt))}</p>
                    <p className="text-sm text-ink/70">
                      {t('measures.source', { source: source(m.source) })}
                    </p>
                  </div>
                  <button
                    className="btn-danger min-h-11 shrink-0"
                    aria-label={t('measures.deleteLabel', {
                      type: typeName(m.kind, types.data ?? []),
                      date: when.format(new Date(m.measuredAt)),
                    })}
                    onClick={() => setPending(m)}
                  >
                    {t('measures.delete')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </AsyncView>
      </section>

      {pending && (
        <ConfirmDialog
          open
          title={t('measures.deleteTitle')}
          description={t('measures.deleteText')}
          confirmLabel={t('measures.delete')}
          onConfirm={() => void confirm()}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
