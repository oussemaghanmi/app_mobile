import { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { AsyncView } from '@/components/AsyncView';
import { useAuth } from '@/features/auth/AuthProvider';
import { homePathFor } from '@/features/auth/permissions';
import { adherenceOf } from '@/features/medicaments/status';
import { TIME_24H, intlLocale } from '@/lib/format';
import * as api from '../api';
import { usePatientRecord } from '../hooks';
import { AppointmentForm } from './AppointmentForm';
import { MoodChart } from './MoodChart';
import { PrescriptionsSection } from './PrescriptionsSection';
import { NursingNotesSection } from './NursingNotesSection';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { LendDeviceSection } from '@/features/appareils/components/LendDeviceSection';
import { MeasurementChartsSection } from '@/features/mesures/components/MeasurementCharts';
import { Tabs } from '@/components/ui/Tabs';
import { useOpenAlerts } from '../hooks';
import { summarize } from '../triage';
import { LevelBadge, ReasonChips } from './TriageBits';
import { SafetySection } from './SafetySection';

type TabKey = 'summary' | 'treatment' | 'followup' | 'safety';
const TAB_KEYS: TabKey[] = ['summary', 'treatment', 'followup', 'safety'];

/**
 * Fiche patient (médecin / infirmier affecté) : identité, humeur 30 jours, symptômes, observance,
 * prescriptions, observations infirmières, rendez-vous. Jamais le journal privé.
 */
export default function PatientRecord() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  const { profile } = useAuth();
  const locale = intlLocale(i18n.language);
  const record = usePatientRecord(id);
  const [addingAppt, setAddingAppt] = useState(false);
  const [deleteAppointmentId, setDeleteAppointmentId] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab') as TabKey | null;
  const tab: TabKey = requested && TAB_KEYS.includes(requested) ? requested : 'summary';
  const setTab = (k: TabKey) => setParams(k === 'summary' ? {} : { tab: k }, { replace: true });
  const alerts = useOpenAlerts(id, profile?.id);
  const triage = useMemo(() => {
    const p = record.patient.data;
    if (!p) return null;
    return summarize([p], {
      symptoms: record.symptoms.data ?? [],
      moods: (record.moods.data ?? []).map((m) => ({ ...m, patient_id: p.id })),
      intakes: (record.intakes.data ?? []).map((i) => ({ ...i, patient_id: p.id })),
      events: (alerts.data ?? []).map((a) => ({
        id: a.id,
        patient_id: p.id,
        kind: a.kind,
        created_at: a.createdAt,
      })),
      zones: [],
      appointments: [],
      notes: [],
    })[0];
  }, [record.patient.data, record.symptoms.data, record.moods.data, record.intakes.data, alerts.data]);
  const name = (p: { first_name: string; last_name: string } | null) =>
    p ? `${p.first_name} ${p.last_name}`.trim() : '—';
  const fmtDate = (iso: string, withTime = false) =>
    new Date(iso).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
      ...(withTime ? TIME_24H : {}),
    });
  const adherence = record.intakes.data ? adherenceOf(record.intakes.data) : null;
  const missed = (record.intakes.data ?? []).filter(
    (i) => i.status !== 'taken' && new Date(i.scheduled_at).getTime() < Date.now() - 2 * 3600_000,
  ).length;

  if (!profile) return null;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4">
      <AsyncView state={record.patient} isEmpty={(p) => p === null} empty={t('pro.record.notFound')}>
        {(p) => (
          <ScreenHeader
            title={name(p)}
            subtitle={t('pro.record.subtitle')}
            backTo={homePathFor(profile.role)}
          />
        )}
      </AsyncView>

      <p role="note" className="flex gap-2 rounded-xl bg-ink/5 px-3 py-2 text-sm">
        <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{t('pro.record.privacy')}</span>
      </p>

      {triage && (
        <section className="card flex flex-col gap-1" aria-labelledby="triage-title">
          <div className="flex items-center justify-between gap-2">
            <h2 id="triage-title" className="text-lg">
              {t('pro.triage.title')}
            </h2>
            <LevelBadge level={triage.level} />
          </div>
          {triage.reasons.length ? (
            <ReasonChips reasons={triage.reasons} />
          ) : (
            <p className="text-sm text-sage-dark">{t('pro.triage.nothing')}</p>
          )}
          <p className="mt-1 text-xs text-ink/70">{t('pro.triage.disclaimer')}</p>
        </section>
      )}

      <Tabs
        label={t('pro.record.tabsLabel')}
        active={tab}
        onChange={setTab}
        tabs={[
          { key: 'summary', label: t('pro.record.tab.summary'), icon: 'chart' },
          { key: 'treatment', label: t('pro.record.tab.treatment'), icon: 'pill' },
          { key: 'followup', label: t('pro.record.tab.followup'), icon: 'calendar' },
          {
            key: 'safety',
            label: alerts.data?.length
              ? `${t('pro.record.tab.safety')} (${alerts.data.length})`
              : t('pro.record.tab.safety'),
            icon: 'shield',
          },
        ]}
      >
        {tab === 'summary' && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <section className="card">
                <h2 className="text-sm font-normal text-ink/70">{t('pro.record.adherence30')}</h2>
                <p className="text-3xl font-bold text-terracotta-dark">{adherence ?? '–'}%</p>
              </section>
              <section className="card">
                <h2 className="text-sm font-normal text-ink/70">{t('pro.record.missed30')}</h2>
                <p className="text-3xl font-bold text-ink">{record.intakes.data ? missed : '–'}</p>
              </section>
            </div>

            <section className="card">
              <AsyncView state={record.moods}>{(moods) => <MoodChart moods={moods} />}</AsyncView>
            </section>

            <MeasurementChartsSection patientId={id} />

            <section className="card" aria-labelledby="symptoms-title">
              <h2 id="symptoms-title" className="text-lg">
                {t('pro.symptoms')}
              </h2>
              <AsyncView
                state={record.symptoms}
                isEmpty={(l) => l.length === 0}
                empty={t('journal.symptoms.empty')}
              >
                {(list) => (
                  <ul className="mt-2 divide-y divide-black/5">
                    {list.map((s) => (
                      <li key={s.id} className="py-2">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="text-ink/70">{fmtDate(s.logged_at, true)}</span>
                          <span className="rounded-full bg-terracotta/10 px-2 py-0.5">
                            {t('journal.symptoms.painShort', { value: s.pain_level ?? 0 })}
                          </span>
                          <span className="rounded-full bg-sage/15 px-2 py-0.5">
                            {t('journal.symptoms.stoolsShort', { value: s.stools_per_day ?? 0 })}
                          </span>
                          {s.on_period && <span className="rounded-full bg-cream px-2 py-0.5">🌸</span>}
                        </div>
                        {s.notes && <p className="mt-1 text-sm whitespace-pre-line">{s.notes}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </AsyncView>
            </section>
          </div>
        )}
        {tab === 'treatment' && (
          <div className="flex flex-col gap-4">
            <PrescriptionsSection
              patientId={id}
              state={record.prescriptions}
              fmtDate={(iso) => fmtDate(iso)}
            />

            <LendDeviceSection patientId={id} />
          </div>
        )}
        {tab === 'followup' && (
          <div className="flex flex-col gap-4">
            <NursingNotesSection patientId={id} state={record.notes} fmtDate={(iso) => fmtDate(iso, true)} />

            <section className="card" aria-labelledby="appt-title">
              <div className="flex items-center justify-between">
                <h2 id="appt-title" className="text-lg">
                  {t('pro.appointments.title')}
                </h2>
                <button
                  className="min-h-11 px-2 text-sm font-medium text-sage-dark underline"
                  aria-expanded={addingAppt}
                  onClick={() => setAddingAppt((a) => !a)}
                >
                  {addingAppt ? t('common.cancel') : `+ ${t('pro.appointments.new')}`}
                </button>
              </div>
              {addingAppt && (
                <AppointmentForm
                  onSubmit={async (input) => {
                    await api.createAppointment(id, input);
                    setAddingAppt(false);
                    record.appointments.reload();
                  }}
                />
              )}
              <AsyncView
                state={record.appointments}
                isEmpty={(l) => l.length === 0}
                empty={t('pro.appointments.empty')}
              >
                {(list) => (
                  <ul className="mt-2 divide-y divide-black/5">
                    {list.map((a) => (
                      <li key={a.id} className="flex items-center gap-2 py-2 text-sm">
                        <span className="flex-1">
                          <Icon name="calendar" className="me-1 inline h-4 w-4 align-[-3px] text-sage-dark" />
                          {fmtDate(a.starts_at, true)}
                          {a.location ? ` · ${a.location}` : ''}
                        </span>
                        {a.professional_id === profile.id && (
                          <button
                            className="min-h-11 px-2 text-terracotta-dark"
                            onClick={() => setDeleteAppointmentId(a.id)}
                          >
                            {t('community.delete')}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </AsyncView>
            </section>
          </div>
        )}
        {tab === 'safety' && (
          <SafetySection
            patientId={id}
            me={profile.id}
            name={record.patient.data ? name(record.patient.data) : undefined}
          />
        )}
      </Tabs>

      <ConfirmDialog
        open={deleteAppointmentId !== null}
        title={t('pro.appointments.confirmDeleteTitle')}
        description={t('pro.appointments.confirmDelete')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={async () => {
          if (deleteAppointmentId) {
            await api.deleteAppointment(deleteAppointmentId);
            record.appointments.reload();
            setDeleteAppointmentId(null);
          }
        }}
        onCancel={() => setDeleteAppointmentId(null)}
      />
    </div>
  );
}
