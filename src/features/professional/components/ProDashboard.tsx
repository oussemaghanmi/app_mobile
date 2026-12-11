import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/features/auth/AuthProvider';
import { AsyncView } from '@/components/AsyncView';
import { Icon, type IconName } from '@/components/ui/Icon';
import { intlLocale, timeAgo } from '@/lib/format';
import { usePanel } from '../hooks';
import {
  FILTERS,
  SORTS,
  matchesFilter,
  matchesQuery,
  panelStats,
  sortSummaries,
  summarize,
  type Filter,
  type PatientSummary,
  type Sort,
  levelStripe,
} from '../triage';
import { LevelBadge, ReasonChips } from './TriageBits';

/**
 * Tableau de bord Médecin / Infirmier : statistiques, sécurité (alertes et zones, sans aucune coordonnée), liste des
 * patients affectés triée par urgence avec recherche et filtres. Données filtrées par RLS ; jamais le journal privé.
 */
export default function ProDashboard() {
  const { t, i18n } = useTranslation();
  const { profile } = useAuth();
  const panel = usePanel(profile?.id);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('urgency');
  const [query, setQuery] = useState('');
  const locale = intlLocale(i18n.language);
  const isNurse = profile?.role === 'nurse';

  const summaries = useMemo(
    () => (panel.data ? summarize(panel.data.patients, panel.data.data) : []),
    [panel.data],
  );
  const stats = panelStats(summaries);
  const visible = sortSummaries(
    summaries.filter((s) => matchesFilter(s, filter) && matchesQuery(s, query)),
    sort,
    locale,
  );
  const toggle = (f: Filter) => setFilter((cur) => (cur === f ? 'all' : f));

  const statCards: { key: string; value: string; icon: IconName; filter: Filter; warm?: boolean }[] = [
    { key: 'patients', value: String(stats.patients), icon: 'community', filter: 'all' },
    { key: 'urgent', value: String(stats.urgent), icon: 'alert', filter: 'urgent', warm: true },
    { key: 'watch', value: String(stats.watch), icon: 'eye', filter: 'watch', warm: true },
    {
      key: 'adherence',
      value: stats.adherence === null ? '–' : `${stats.adherence}%`,
      icon: 'pill',
      filter: 'adherence',
    },
    { key: 'appointments', value: String(stats.appointmentsWeek), icon: 'calendar', filter: 'appointments' },
    { key: 'noZone', value: String(stats.withoutZone), icon: 'pin', filter: 'no_zone', warm: true },
  ];

  const safety = (
    <section className="card" aria-labelledby="safety-title">
      <h2 id="safety-title" className="flex items-center gap-2 text-lg">
        <Icon name="shield" className="h-5 w-5 text-sage-dark" />
        {t('pro.safety.title')}
      </h2>
      <p className="mt-1 text-sm text-ink/70">{t('pro.safety.intro')}</p>
      <div className="mt-3">
        <div className="flex justify-between text-sm">
          <span>{t('pro.safety.coverage')}</span>
          <span className="font-bold">
            {stats.patients - stats.withoutZone}/{stats.patients}
          </span>
        </div>
        <div
          className="mt-1 h-2.5 overflow-hidden rounded-full bg-ink/10"
          role="img"
          aria-label={t('pro.safety.coverageLabel', {
            covered: stats.patients - stats.withoutZone,
            total: stats.patients,
          })}
        >
          <div
            className="h-full rounded-full bg-sage-dark"
            style={{
              width: `${stats.patients ? (100 * (stats.patients - stats.withoutZone)) / stats.patients : 0}%`,
            }}
          />
        </div>
      </div>
      {summaries.some((s) => s.proposedZones > 0) && (
        <p className="mt-2 text-sm">
          {t('pro.safety.proposed', { count: summaries.reduce((n, s) => n + s.proposedZones, 0) })}
        </p>
      )}
      {stats.openAlerts > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {summaries
            .filter((s) => s.openAlerts.length)
            .flatMap((s) => s.openAlerts.map((a) => ({ s, a })))
            .map(({ s, a }) => (
              <li key={a.id}>
                <Link
                  to={`patients/${s.id}?tab=safety`}
                  className="flex min-h-11 items-center gap-2 rounded-xl bg-terracotta/10 px-3 py-2 text-sm active:bg-terracotta/20"
                >
                  <Icon
                    name={a.kind === 'sos' ? 'alert' : a.kind === 'zone_exit' ? 'pin' : 'clock'}
                    className="h-5 w-5 shrink-0 text-terracotta-dark"
                  />
                  <span className="flex-1">
                    <span className="font-medium">
                      {s.firstName} {s.lastName}
                    </span>{' '}
                    — {t(`pro.triage.reason.${a.kind}`)}
                  </span>
                  <span className="text-xs text-ink/70">{timeAgo(a.created_at, i18n.language)}</span>
                </Link>
              </li>
            ))}
        </ul>
      ) : (
        <p className="mt-3 flex items-center gap-2 text-sm text-sage-dark">
          <Icon name="check" className="h-4 w-4" />
          {t('pro.safety.noAlert')}
        </p>
      )}
      <p className="mt-3 text-xs text-ink/70">{t('pro.safety.consentNote')}</p>
    </section>
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4">
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink/70">
            {new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <h1 className="text-2xl">
            {t(isNurse ? 'pro.dash.helloNurse' : 'pro.dash.helloDoctor', {
              name: profile?.last_name || profile?.first_name || '',
            })}
          </h1>
          <span className="mt-1 inline-block rounded-full bg-sage/20 px-3 py-0.5 text-xs font-medium text-sage-dark">
            {t(isNurse ? 'pro.dash.roleNurse' : 'pro.dash.roleDoctor')}
          </span>
        </div>
        <Link
          to="settings"
          aria-label={t('sections.settings')}
          className="-me-2 flex min-h-11 min-w-11 items-center justify-center rounded-full text-sage-dark active:bg-sage/10"
        >
          <Icon name="settings" />
        </Link>
      </header>

      <AsyncView state={panel}>
        {() => (
          <>
            {stats.openAlerts > 0 && (
              <button
                type="button"
                onClick={() => setFilter('alerts')}
                className="flex min-h-11 items-center gap-3 rounded-2xl bg-terracotta-dark px-4 py-3 text-start text-white shadow-sm"
              >
                <Icon name="alert" className="h-6 w-6 shrink-0" />
                <span className="flex-1 font-medium">
                  {t('pro.dash.alertBanner', { count: stats.openAlerts })}
                </span>
                <Icon name="chevron" className="h-5 w-5 -rotate-90 rtl:rotate-90" />
              </button>
            )}

            <section aria-labelledby="stats-title">
              <h2 id="stats-title" className="sr-only">
                {t('pro.dash.statsTitle')}
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {statCards.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    aria-pressed={filter === c.filter && c.filter !== 'all'}
                    onClick={() => (c.filter === 'all' ? setFilter('all') : toggle(c.filter))}
                    className={`card flex min-h-20 items-center gap-3 text-start transition-shadow ${filter === c.filter && c.filter !== 'all' ? 'ring-2 ring-sage-dark' : ''}`}
                  >
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${c.warm ? 'bg-terracotta/15 text-terracotta-dark' : 'bg-sage/20 text-sage-dark'}`}
                    >
                      <Icon name={c.icon} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-2xl leading-tight font-bold">{c.value}</span>
                      <span className="block text-xs text-ink/70">{t(`pro.dash.stat.${c.key}`)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {isNurse && safety}

            <section aria-labelledby="list-title" className="flex flex-col gap-3">
              <h2 id="list-title" className="text-lg">
                {t('pro.patients')}
              </h2>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="relative flex-1">
                  <span className="sr-only">{t('pro.dash.search')}</span>
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('pro.dash.search')}
                    className="input w-full"
                  />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <span className="shrink-0 text-ink/70">{t('pro.dash.sortBy')}</span>
                  <select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as Sort)}
                    className="input min-h-11 flex-1"
                  >
                    {SORTS.map((s) => (
                      <option key={s} value={s}>
                        {t(`pro.dash.sort.${s}`)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div
                role="group"
                aria-label={t('pro.dash.filters')}
                className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
              >
                {FILTERS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={filter === f}
                    onClick={() => setFilter(f)}
                    className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-medium ${filter === f ? 'bg-sage-dark text-white' : 'bg-white text-ink/70 shadow-sm'}`}
                  >
                    {t(`pro.dash.filter.${f}`)}
                    <span className="ms-1 opacity-80">
                      ({summaries.filter((s) => matchesFilter(s, f)).length})
                    </span>
                  </button>
                ))}
              </div>
              <p className="text-sm text-ink/70" aria-live="polite">
                {t('pro.dash.shown', { count: visible.length })}
              </p>
              {summaries.length === 0 ? (
                <p className="card text-center text-ink/70">{t('pro.noPatients')}</p>
              ) : visible.length === 0 ? (
                <p className="card text-center text-ink/70">{t('pro.dash.noMatch')}</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {visible.map((s) => (
                    <li key={s.id}>
                      <PatientCard s={s} lang={i18n.language} locale={locale} />
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-ink/70">{t('pro.triage.disclaimer')}</p>
            </section>

            {!isNurse && safety}
          </>
        )}
      </AsyncView>
    </div>
  );
}

const MOODS = ['😣', '🙁', '😐', '🙂', '😄'];

function PatientCard({ s, lang, locale }: { s: PatientSummary; lang: string; locale: string }) {
  const { t } = useTranslation();
  const initials = `${s.firstName[0] ?? ''}${s.lastName[0] ?? ''}`.toUpperCase() || '?';
  return (
    <Link
      to={`patients/${s.id}`}
      className={`card block border-s-4 active:bg-sage/5 ${levelStripe(s.level)}`}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-bold ${s.level === 'urgent' ? 'bg-terracotta/15 text-terracotta-dark' : 'bg-sage/20 text-sage-dark'}`}
        >
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">
            {s.firstName} {s.lastName}
          </p>
          <p className="text-xs text-ink/70">
            {s.lastActivity
              ? t('pro.dash.lastActivity', { when: timeAgo(s.lastActivity, lang) })
              : t('pro.dash.noActivity')}
          </p>
        </div>
        <LevelBadge level={s.level} />
        <Icon name="chevron" className="h-5 w-5 shrink-0 -rotate-90 text-sage-dark rtl:rotate-90" />
      </div>
      <ReasonChips reasons={s.reasons} />
      <dl className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
        <div className="rounded-xl bg-cream px-1 py-2">
          <dt className="text-ink/70">{t('pro.dash.pain')}</dt>
          <dd className="text-base font-bold">{s.lastPain ?? '–'}</dd>
        </div>
        <div className="rounded-xl bg-cream px-1 py-2">
          <dt className="text-ink/70">{t('pro.dash.stools')}</dt>
          <dd className="text-base font-bold">{s.lastStools ?? '–'}</dd>
        </div>
        <div className="rounded-xl bg-cream px-1 py-2">
          <dt className="text-ink/70">{t('pro.dash.adherence7')}</dt>
          <dd className="text-base font-bold">{s.adherence7 === null ? '–' : `${s.adherence7}%`}</dd>
        </div>
        <div className="rounded-xl bg-cream px-1 py-2">
          <dt className="text-ink/70">{t('pro.dash.mood7')}</dt>
          <dd className="text-base font-bold">
            {s.mood7 === null ? (
              '–'
            ) : (
              <>
                <span aria-hidden>{MOODS[Math.min(4, Math.max(0, Math.round(s.mood7) - 1))]}</span>{' '}
                {s.mood7.toLocaleString(locale)}
              </>
            )}
          </dd>
        </div>
      </dl>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink/70">
        <span className="inline-flex items-center gap-1">
          <Icon name="pin" className="h-4 w-4" />
          {s.activeZones ? t('pro.dash.zones', { count: s.activeZones }) : t('pro.dash.noZone')}
          {s.proposedZones > 0 && ` · ${t('pro.dash.zonesProposed', { count: s.proposedZones })}`}
        </span>
        {s.nextAppointment && (
          <span className="inline-flex items-center gap-1">
            <Icon name="calendar" className="h-4 w-4" />
            {new Date(s.nextAppointment).toLocaleDateString(locale, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
            })}
          </span>
        )}
        {s.lastNote && (
          <span className="inline-flex items-center gap-1">
            <Icon name="comment" className="h-4 w-4" />
            {t('pro.dash.lastNote', { when: timeAgo(s.lastNote, lang) })}
          </span>
        )}
      </div>
    </Link>
  );
}
