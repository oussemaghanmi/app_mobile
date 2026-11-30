import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { habitEnabled, setHabitEnabled } from '../habitPrefs';

/** Paramètres : interrupteur de « Changement par rapport à votre habitude » (#166). Enregistré sur l'appareil. */
export function HabitChangeToggle({ patientId }: { patientId: string }) {
  const { t } = useTranslation();
  const [on, setOn] = useState(() => habitEnabled(patientId));
  return (
    <section className="card flex flex-col gap-2" aria-labelledby="habit-toggle-title">
      <h2 id="habit-toggle-title">{t('habit.toggleTitle')}</h2>
      <label className="flex min-h-11 items-center justify-between gap-3">
        {t('habit.toggleLabel')}
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0 accent-sage-dark"
          checked={on}
          onChange={(e) => {
            setOn(e.target.checked);
            setHabitEnabled(patientId, e.target.checked);
          }}
        />
      </label>
      <p className="text-sm text-ink/70">{t('habit.toggleHelp')}</p>
    </section>
  );
}
