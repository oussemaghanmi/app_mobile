// « Pourquoi ce délai ? » (#205) : délais par créneau et compteurs locaux, calculés sur le téléphone.
import { fetchIntakesBetween } from '@/features/medicaments/api';
import type { Intake } from '@/features/medicaments/types';
import type { FollowUpSettings } from './followups';
import {
  followUpStats,
  readFollowUpLog,
  ROUTINE_WINDOW_DAYS,
  routineDelays,
  slotKey,
  type FollowUpStats,
  type SlotRoutine,
} from './routine';

export interface Explanation {
  slots: (SlotRoutine & { label: string })[];
  stats: FollowUpStats;
}

export async function explainDelays(
  settings: FollowUpSettings,
  now = new Date(),
  load: (from: Date, to: Date) => Promise<Intake[]> = fetchIntakesBetween,
): Promise<Explanation> {
  const history = await load(new Date(now.getTime() - ROUTINE_WINDOW_DAYS * 24 * 3600_000), now);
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
  const labels = new Map(
    history.map((i) => [
      slotKey(i.prescription_id, new Date(i.scheduled_at)),
      `${i.prescriptions?.medication ?? ''} · ${slotKey('', new Date(i.scheduled_at)).slice(1)}`,
    ]),
  );
  return {
    slots: [...routines.values()].map((r) => ({ ...r, label: labels.get(r.slot) ?? '' })),
    stats: followUpStats(
      readFollowUpLog(),
      new Map(history.map((i) => [i.id, i.taken_at ? new Date(i.taken_at) : null])),
      now,
    ),
  };
}
