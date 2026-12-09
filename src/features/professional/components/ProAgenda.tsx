import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/features/auth/AuthProvider';
import { homePathFor } from '@/features/auth/permissions';
import { AsyncView } from '@/components/AsyncView';
import { Icon } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { dayKey } from '@/features/medicaments/status';
import { formatTime, intlLocale } from '@/lib/format';
import { useAgenda } from '../hooks';

/** Agenda du soignant : rendez-vous de ses patients affectés sur les 14 prochains jours, groupés par jour. */
export default function ProAgenda() {
  const { t, i18n } = useTranslation();
  const { profile } = useAuth();
  const agenda = useAgenda(profile?.id);
  const locale = intlLocale(i18n.language);
  if (!profile) return null;
  const base = homePathFor(profile.role);
  const today = dayKey(new Date());

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4">
      <ScreenHeader title={t('pro.agenda.title')} subtitle={t('pro.agenda.subtitle')} backTo={base} />
      <AsyncView state={agenda} isEmpty={(l) => l.length === 0} empty={t('pro.agenda.empty')}>
        {(list) => {
          const days = new Map<string, typeof list>();
          for (const a of list) {
            const k = dayKey(new Date(a.starts_at));
            days.set(k, [...(days.get(k) ?? []), a]);
          }
          return (
            <div className="flex flex-col gap-4">
              {[...days].map(([day, items]) => (
                <section key={day} aria-labelledby={`day-${day}`}>
                  <h2 id={`day-${day}`} className="mb-2 flex items-center gap-2 text-base">
                    {new Date(`${day}T12:00:00`).toLocaleDateString(locale, {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                    })}
                    {day === today && (
                      <span className="rounded-full bg-terracotta/15 px-2 py-0.5 text-xs text-terracotta-dark">
                        {t('pro.agenda.today')}
                      </span>
                    )}
                  </h2>
                  <ul className="flex flex-col gap-2">
                    {items.map((a) => (
                      <li key={a.id}>
                        <Link
                          to={`${base}/patients/${a.patient_id}`}
                          className="card flex items-center gap-3 active:bg-sage/5"
                        >
                          <span className="flex h-12 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-sage/20 text-sm font-bold text-sage-dark">
                            {formatTime(a.starts_at, locale)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">
                              {a.patient ? `${a.patient.first_name} ${a.patient.last_name}` : '—'}
                            </span>
                            <span className="block text-xs text-ink/70">
                              {t('pro.agenda.duration', { minutes: a.duration_minutes })}
                              {a.location ? ` · ${a.location}` : ''}
                              {a.professional_id === profile.id ? ` · ${t('pro.agenda.mine')}` : ''}
                            </span>
                          </span>
                          <Icon
                            name="chevron"
                            className="h-5 w-5 shrink-0 -rotate-90 text-sage-dark rtl:rotate-90"
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          );
        }}
      </AsyncView>
    </div>
  );
}
