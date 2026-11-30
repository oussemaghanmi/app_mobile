import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui/Icon';
import { todayInTunis } from '@/lib/dates';
import { proposeMedication } from '../api';
import type { PrescriptionInput } from '../types';
import { MedicationCombobox } from './MedicationCombobox';

const today = () => todayInTunis();
/** Longueur maximale de la note (contrainte de la base, migration 0027). */
const MISSED_NOTE_MAX = 500;
const emptyPrescription = (): PrescriptionInput => ({
  medication: '',
  dosage: '',
  times_of_day: ['08:00'],
  start_date: today(),
  end_date: '',
  missed_dose_note: '',
});

interface Props {
  initial?: PrescriptionInput;
  onSubmit: (input: PrescriptionInput) => Promise<void>;
  onCancel: () => void;
}

/** Formulaire de prescription (médecin) : médicament, dosage, horaires multiples, dates. */
export function PrescriptionForm({ initial, onSubmit, onCancel }: Props) {
  const { t } = useTranslation();
  const [value, setValue] = useState<PrescriptionInput>(initial ?? emptyPrescription());
  const [status, setStatus] = useState<'idle' | 'busy' | 'error' | 'dates'>('idle');
  const set = <K extends keyof PrescriptionInput>(k: K, v: PrescriptionInput[K]) =>
    setValue((s) => ({ ...s, [k]: v }));
  const setTime = (i: number, v: string) =>
    set(
      'times_of_day',
      value.times_of_day.map((x, j) => (j === i ? v : x)),
    );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (value.end_date && value.end_date < value.start_date) return setStatus('dates');
    setStatus('busy');
    try {
      // Nom libre : proposé à l'équipe comme candidat (visible de ce seul médecin). Refus ou panne : la prescription
      // s'enregistre quand même avec le nom écrit, sans lien (le médecin n'est jamais bloqué).
      let glossary_id = value.glossary_id ?? null;
      // Modification sans changer le nom : rien à proposer (lier une ancienne ordonnance créerait une version inutile).
      const renamed = !initial || value.medication.trim() !== initial.medication.trim();
      if (glossary_id === null && renamed) {
        try {
          glossary_id = await proposeMedication(value.medication);
        } catch {
          glossary_id = null;
        }
      }
      await onSubmit({ ...value, glossary_id });
    } catch {
      setStatus('error');
    }
  };

  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-2 rounded-xl bg-cream p-3">
      <MedicationCombobox
        label={t('pro.rx.medication')}
        value={value.medication}
        glossaryId={value.glossary_id ?? null}
        onChange={(name, glossary_id) => setValue((s) => ({ ...s, medication: name, glossary_id }))}
      />
      <label className="text-sm">
        {t('pro.rx.dosage')}
        <input
          required
          maxLength={120}
          className="input mt-1 min-h-11"
          placeholder={t('pro.rx.dosagePlaceholder')}
          value={value.dosage}
          onChange={(e) => set('dosage', e.target.value)}
        />
      </label>
      <fieldset className="text-sm">
        <legend>{t('pro.rx.times')}</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {value.times_of_day.map((time, i) => (
            <div key={i} className="flex items-center gap-1">
              <input
                type="time"
                required
                aria-label={t('pro.rx.timeN', { n: i + 1 })}
                className="input min-h-11 w-28"
                value={time}
                onChange={(e) => setTime(i, e.target.value)}
              />
              {value.times_of_day.length > 1 && (
                <button
                  type="button"
                  className="h-11 w-11 rounded-full text-terracotta-dark"
                  aria-label={t('pro.rx.removeTime', { n: i + 1 })}
                  onClick={() =>
                    set(
                      'times_of_day',
                      value.times_of_day.filter((_, j) => j !== i),
                    )
                  }
                >
                  <Icon name="close" className="mx-auto h-5 w-5" />
                </button>
              )}
            </div>
          ))}
          {value.times_of_day.length < 8 && (
            <button
              type="button"
              className="min-h-11 rounded-full border border-sage px-3 text-sage-dark"
              onClick={() => set('times_of_day', [...value.times_of_day, '12:00'])}
            >
              + {t('pro.rx.addTime')}
            </button>
          )}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-sm">
          {t('pro.rx.start')}
          <input
            type="date"
            required
            className="input mt-1 min-h-11"
            value={value.start_date}
            onChange={(e) => set('start_date', e.target.value)}
          />
        </label>
        <label className="text-sm">
          {t('pro.rx.end')}
          <input
            type="date"
            className="input mt-1 min-h-11"
            value={value.end_date}
            min={value.start_date}
            onChange={(e) => set('end_date', e.target.value)}
          />
        </label>
      </div>
      <label className="text-sm">
        {t('pro.rx.missedNote')}
        <textarea
          maxLength={MISSED_NOTE_MAX}
          rows={3}
          dir="auto"
          className="input mt-1 min-h-11"
          aria-describedby="rx-missed-help"
          value={value.missed_dose_note}
          onChange={(e) => set('missed_dose_note', e.target.value)}
        />
      </label>
      <p id="rx-missed-help" className="text-xs text-ink/70">
        {t('pro.rx.missedNoteHelp')}
      </p>
      <p className="text-xs text-ink/70">
        {t('pro.rx.missedNoteCount', { used: value.missed_dose_note.length, max: MISSED_NOTE_MAX })}
      </p>
      {status === 'dates' && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('pro.rx.datesError')}
        </p>
      )}
      {status === 'error' && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('common.error')}
        </p>
      )}
      <div className="flex gap-2">
        <button className="btn min-h-11 flex-1" disabled={status === 'busy'}>
          {t('settings.save')}
        </button>
        <button type="button" className="btn-danger min-h-11" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
