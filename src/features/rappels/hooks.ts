import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Profile } from '@/features/auth/types';
import { fetchIntakesBetween, INTAKE_HORIZON_DAYS, markIntakeTaken } from '@/features/medicaments/api';
import { getCheckinSettings } from '@/features/verification/api';
import { parseTime } from '@/features/verification/schedule';
import { recordFollowUps, ROUTINE_WINDOW_DAYS, routineDelays, slotKey } from './routine';
import {
  FOLLOWUPS_CHANGED,
  nextFollowUp,
  planNotifications,
  readFollowUpSettings,
  type PlannedNotification,
  type QuietWindow,
} from './followups';
import {
  cancelAllReminders,
  cancelReminder,
  notificationBudget,
  onFollowUpAction,
  remindersSupported,
  replacePlannedNotifications,
  requestPermission,
  scheduleFollowUp,
  type ReminderTexts,
} from './notifications';

export { FOLLOWUPS_CHANGED };

/** Plage de silence de « Allez-vous bien ? » (#120), reprise pour les suivis ; aucune si non réglée. */
async function quietWindow(): Promise<QuietWindow | undefined> {
  const s = await getCheckinSettings().catch(() => null);
  if (!s) return undefined;
  return { start: parseTime(s.quiet_start), end: parseTime(s.quiet_end) };
}

function useReminderTexts(): Pick<ReminderTexts, 'reminder' | 'followUp' | 'evening'> & {
  taken: string;
  later: string;
} {
  const { t } = useTranslation();
  return {
    reminder: (n: PlannedNotification) => ({
      title: t('reminders.title'),
      body: t('reminders.body', { medication: n.medication, dosage: n.dosage }),
    }),
    // Jamais « prenez-le maintenant » ni consigne de rattrapage, jamais la note du médecin (écran verrouillé).
    followUp: (n: PlannedNotification) => ({
      title: t('reminders.followUpTitle'),
      body: t('reminders.followUpBody', { medication: n.medication }),
    }),
    // Rappel du soir : générique (aucun nom de médicament sur l'écran verrouillé), aucune consigne de rattrapage.
    evening: () => ({ title: t('reminders.eveningTitle'), body: t('reminders.eveningBody') }),
    taken: t('reminders.followUpTaken'),
    later: t('reminders.followUpLater'),
  };
}

/**
 * Programme une notification locale par prise en attente des 7 prochains jours, et le suivi « Avez-vous pris… ? »
 * si la personne l'a activé (#204). Reprogramme à l'ouverture, au retour au premier plan, au changement de langue,
 * quand `notif_meds` ou le réglage des suivis change. Sur le web : ne fait rien.
 */
export function useMedicationReminders(profile: Profile | null, intakesReady: boolean) {
  const { i18n } = useTranslation();
  const texts = useReminderTexts();
  const enabled = !!profile && profile.role === 'patient' && profile.notif_meds;

  useEffect(() => {
    if (!remindersSupported() || !profile || !intakesReady) return;
    let alive = true;

    const sync = async () => {
      try {
        if (!enabled) return void (await cancelAllReminders());
        if ((await requestPermission()) !== 'granted') return;
        const now = new Date();
        const until = new Date(now.getTime() + INTAKE_HORIZON_DAYS * 24 * 3600_000);
        const settings = readFollowUpSettings();
        // Avec les suivis, les prises des 3 dernières heures gardent leur suivi si son heure est encore à venir. Avec le
        // rappel du soir, toutes les prises d'aujourd'hui sont lues : une prise du matin encore en attente le justifie.
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const from = settings.evening
          ? startOfToday
          : settings.enabled
            ? new Date(now.getTime() - 3 * 3600_000)
            : now;
        const intakes = await fetchIntakesBetween(from, until);
        const quiet = settings.enabled ? await quietWindow() : undefined;
        if (!alive) return;
        const pending = intakes
          .filter((i) => i.status === 'pending')
          .map((i) => ({
            intakeId: i.id,
            at: new Date(i.scheduled_at),
            medication: i.prescriptions?.medication ?? '',
            dosage: i.prescriptions?.dosage ?? '',
          }));
        // « Adapter à ma routine » (#205) : délai calculé sur le téléphone à partir des heures de cochage passées.
        let delayFor: ((intakeId: string) => number) | undefined;
        if (settings.enabled && settings.adaptive) {
          const history = await fetchIntakesBetween(
            new Date(now.getTime() - ROUTINE_WINDOW_DAYS * 24 * 3600_000),
            now,
          );
          if (!alive) return;
          const routines = routineDelays(
            history
              .filter((i) => i.status === 'taken' && i.taken_at)
              .map((i) => ({
                slot: slotKey(i.prescription_id, new Date(i.scheduled_at)),
                scheduledAt: new Date(i.scheduled_at),
                takenAt: new Date(i.taken_at!),
              })),
            settings.delayMinutes,
            now,
          );
          const slotOf = new Map(
            intakes.map((i) => [i.id, slotKey(i.prescription_id, new Date(i.scheduled_at))]),
          );
          delayFor = (id) => routines.get(slotOf.get(id) ?? '')?.delayMinutes ?? settings.delayMinutes;
        }
        const planned = planNotifications(pending, settings, {
          now,
          quiet,
          budget: notificationBudget(),
          delayFor,
        });
        await replacePlannedNotifications(planned, texts);
        recordFollowUps(
          planned.filter((p) => p.kind === 'followup'),
          now,
        );
      } catch {
        // Un échec de programmation ne doit jamais bloquer l'application.
      }
    };

    sync();
    const onVisible = () => document.visibilityState === 'visible' && sync();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(FOLLOWUPS_CHANGED, sync);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(FOLLOWUPS_CHANGED, sync);
    };
    // La langue change les textes : les notifications sont alors reprogrammées.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, intakesReady, profile, i18n.language]);
}

/**
 * Réponse depuis un suivi (#204). « Pris » : l'application s'ouvre et coche la prise (la session est disponible) ;
 * en cas d'échec, l'écran des médicaments s'ouvre pour réessayer. « Pas encore » : un seul nouveau suivi.
 */
export function useFollowUpActions() {
  const navigate = useNavigate();
  const texts = useReminderTexts();
  useEffect(
    () =>
      onFollowUpAction(async (e) => {
        if (e.action === 'taken') {
          try {
            await markIntakeTaken(e.intakeId);
            await cancelReminder(e.intakeId).catch(() => undefined);
          } catch {
            // l'écran des médicaments permettra de réessayer
          }
        } else if (e.action === 'later') {
          const next = nextFollowUp(e, readFollowUpSettings(), {
            now: new Date(),
            quiet: await quietWindow(),
          });
          if (next) await scheduleFollowUp(next, texts).catch(() => undefined);
        }
        navigate('/patient/meds');
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigate],
  );
}
