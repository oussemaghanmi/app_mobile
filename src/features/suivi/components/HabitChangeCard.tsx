import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui/Icon';
import { useAuth } from '@/features/auth/AuthProvider';
import { intlLocale } from '@/lib/format';
import { useHabitChanges } from '../habitHooks';
import type { HabitChange } from '../habit';

const LABEL: Record<HabitChange['variable'], string> = {
  pain: 'tracking.pain',
  stools: 'tracking.stools',
  mood: 'tracking.mood',
  adherence: 'tracking.adherence',
};

/**
 * « Vos 5 derniers jours » (#166) : les variables dont la médiane sort de l'habitude de la personne, avec le sens, sans
 * interprétation médicale ni mot de risque. Étiquette « calcul automatique », explication dépliable, au plus un signal
 * par semaine ; rien du tout quand la base ne signale rien.
 */
export function HabitChangeCard() {
  const { t, i18n } = useTranslation();
  const { profile } = useAuth();
  const signals = useHabitChanges(profile?.id);
  const [open, setOpen] = useState(false);
  const whyId = useId();
  if (signals.length === 0) return null;

  const number = new Intl.NumberFormat(intlLocale(i18n.language), { maximumFractionDigits: 1 });
  // L'observance est stockée en fraction (0 à 1) : affichée en pourcentage.
  const value = (s: HabitChange, v: number) =>
    s.variable === 'adherence' ? `${number.format(Math.round(v * 100))} %` : number.format(v);

  return (
    <section className="card flex flex-col gap-2" aria-labelledby="habit-title">
      <div className="flex items-start justify-between gap-2">
        <h2 id="habit-title">{t('habit.title')}</h2>
        <span className="shrink-0 rounded-full bg-sage/15 px-2 py-0.5 text-xs text-sage-dark">
          {t('habit.badge')}
        </span>
      </div>
      <p className="text-sm text-ink/80">{t('habit.intro')}</p>
      <ul className="flex flex-col gap-1">
        {signals.map((s) => (
          <li key={s.variable} className="font-medium">
            {t('habit.line', { variable: t(LABEL[s.variable]), direction: t(`habit.${s.direction}`) })}
          </li>
        ))}
      </ul>
      {/* TODO(validation-médicale) : relire ce texte avec l'équipe soignante. */}
      <p role="note" className="flex gap-2 text-sm text-ink/80">
        <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-sage-dark" />
        <span>{t('habit.note')}</span>
      </p>
      <button
        type="button"
        className="min-h-11 self-start rounded-full border border-sage px-3 text-sm text-sage-dark"
        aria-expanded={open}
        aria-controls={whyId}
        onClick={() => setOpen((o) => !o)}
      >
        {t('habit.why')}
      </button>
      {open && (
        <section
          id={whyId}
          aria-label={t('habit.whyTitle')}
          className="flex flex-col gap-2 rounded-xl bg-sage/10 p-3 text-sm"
        >
          <p>{t('habit.whyData')}</p>
          <p>{t('habit.whyMethod')}</p>
          <ul className="flex flex-col gap-1">
            {signals.map((s) => (
              <li key={s.variable}>
                {t('habit.detail', {
                  variable: t(LABEL[s.variable]),
                  recent: value(s, s.recentMedian),
                  reference: value(s, s.referenceMedian),
                  recentDays: s.recentDays,
                  referenceDays: s.referenceDays,
                })}
              </li>
            ))}
          </ul>
          <p>{t('habit.whyLimits')}</p>
        </section>
      )}
    </section>
  );
}
