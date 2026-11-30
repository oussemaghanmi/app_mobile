import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import * as api from '../api';
import { toLocalInput, typeLabelKey, validateEntry, type EntryError, type EntryField } from '../entry';
import type { MeasurementType } from '../types';

interface Props {
  types: MeasurementType[];
  onSaved: () => void;
}

const ERROR_KEY: Record<EntryError, string> = {
  required: 'measures.errors.required',
  not_number: 'measures.errors.notNumber',
  not_positive: 'measures.errors.notPositive',
  unit_required: 'measures.errors.unitRequired',
  future: 'measures.errors.future',
  date_invalid: 'measures.errors.dateInvalid',
};

/** Saisie manuelle d'une mesure (#122). Validation technique seulement ; aucune mise en garde fondée sur la valeur. */
export function MeasurementForm({ types, onSaved }: Props) {
  const { t } = useTranslation();
  const [code, setCode] = useState(types[0]?.code ?? '');
  const [value1, setValue1] = useState('');
  const [value2, setValue2] = useState('');
  const [unit, setUnit] = useState('');
  const [measuredAt, setMeasuredAt] = useState(() => toLocalInput(new Date()));
  const [errors, setErrors] = useState<Partial<Record<EntryField, EntryError>>>({});
  const [outcome, setOutcome] = useState<'saved' | 'failed' | null>(null);
  const [busy, setBusy] = useState(false);
  const type = types.find((x) => x.code === code) ?? types[0];
  if (!type) return null;

  const label = (ty: MeasurementType) => {
    const l = typeLabelKey(ty);
    return 'key' in l ? t(l.key) : l.text;
  };
  const labels =
    type.code === 'blood_pressure'
      ? [t('measures.systolic'), t('measures.diastolic')]
      : type.valueCount === 2
        ? [t('measures.value1'), t('measures.value2')]
        : [t('measures.value')];
  const multiUnit = type.units.length > 1;

  const choose = (c: string) => {
    setCode(c);
    setUnit('');
    setErrors({});
    setOutcome(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setOutcome(null);
    const result = validateEntry({ type, value1, value2, unit, measuredAt }, new Date());
    setErrors(result.errors);
    if (!result.value) return;
    setBusy(true);
    try {
      await api.addMeasurement(result.value);
      setValue1('');
      setValue2('');
      setMeasuredAt(toLocalInput(new Date()));
      setOutcome('saved');
      onSaved();
    } catch {
      setOutcome('failed');
    } finally {
      setBusy(false);
    }
  };

  const field = (id: string, name: EntryField, text: string, value: string, set: (v: string) => void) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {text}
      </label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        className="input min-h-11"
        value={value}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `${id}-error` : undefined}
        onChange={(e) => set(e.target.value)}
      />
      {errors[name] && (
        <p id={`${id}-error`} role="alert" className="text-sm text-terracotta-dark">
          {t(ERROR_KEY[errors[name]])}
        </p>
      )}
    </div>
  );

  return (
    <form onSubmit={submit} noValidate className="card flex flex-col gap-3" aria-labelledby="measure-new">
      <h2 id="measure-new">{t('measures.newTitle')}</h2>
      <div role="radiogroup" aria-labelledby="measure-type" className="flex flex-col">
        <span id="measure-type" className="text-sm font-medium">
          {t('measures.typeLabel')}
        </span>
        {types.map((ty) => (
          <label key={ty.code} className="flex min-h-11 items-center gap-3">
            <input
              type="radio"
              name="measure-type"
              className="h-5 w-5 accent-sage-dark"
              checked={ty.code === type.code}
              onChange={() => choose(ty.code)}
            />
            {label(ty)}
          </label>
        ))}
      </div>

      {field('measure-v1', 'value1', labels[0]!, value1, setValue1)}
      {type.valueCount === 2 && field('measure-v2', 'value2', labels[1]!, value2, setValue2)}

      {multiUnit ? (
        <div className="flex flex-col gap-1">
          <label htmlFor="measure-unit" className="text-sm font-medium">
            {t('measures.unit')}
          </label>
          <select
            id="measure-unit"
            className="input min-h-11"
            value={unit}
            aria-invalid={errors.unit ? true : undefined}
            aria-describedby={errors.unit ? 'measure-unit-error' : undefined}
            onChange={(e) => setUnit(e.target.value)}
          >
            <option value="">{t('measures.unitPlaceholder')}</option>
            {type.units.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          {errors.unit && (
            <p id="measure-unit-error" role="alert" className="text-sm text-terracotta-dark">
              {t(ERROR_KEY[errors.unit])}
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-ink/70">
          <bdi dir="ltr">{type.units[0]}</bdi>
        </p>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="measure-when" className="text-sm font-medium">
          {t('measures.measuredAt')}
        </label>
        <input
          id="measure-when"
          type="datetime-local"
          className="input min-h-11"
          max={toLocalInput(new Date())}
          value={measuredAt}
          aria-invalid={errors.measuredAt ? true : undefined}
          aria-describedby={errors.measuredAt ? 'measure-when-error' : undefined}
          onChange={(e) => setMeasuredAt(e.target.value)}
        />
        {errors.measuredAt && (
          <p id="measure-when-error" role="alert" className="text-sm text-terracotta-dark">
            {t(ERROR_KEY[errors.measuredAt])}
          </p>
        )}
      </div>

      {outcome === 'failed' && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('common.error')}
        </p>
      )}
      {outcome === 'saved' && (
        <p role="status" className="text-sm text-sage-dark">
          {t('measures.saved')}
        </p>
      )}
      <button className="btn" disabled={busy}>
        {t('measures.save')}
      </button>
    </form>
  );
}
