// Planification de la vérification « Allez-vous bien ? » (#120, ADR-0016) : logique pure, heure locale du téléphone.
// La vérification a lieu chaque jour à l'heure CHOISIE par la personne ; si cette heure tombe dans sa plage de
// silence, elle est reportée à la fin de la plage. Aucune heure ni durée n'est fixée ici.

/** « HH:MM » → minutes depuis minuit ; null si invalide. */
export function parseTime(hhmm: string | null | undefined): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)(?::\d{2})?$/.exec(hhmm ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** La minute du jour est-elle dans la plage de silence [début, fin[ (qui peut passer minuit) ? */
export function inQuietWindow(minute: number, quietStart: number | null, quietEnd: number | null): boolean {
  if (quietStart === null || quietEnd === null || quietStart === quietEnd) return false;
  return quietStart < quietEnd
    ? minute >= quietStart && minute < quietEnd
    : minute >= quietStart || minute < quietEnd;
}

export interface CheckinSchedule {
  checkTime: string;
  quietStart?: string | null;
  quietEnd?: string | null;
}

/** Prochaine vérification strictement après `now` ; null si l'heure n'est pas valide. */
export function nextCheckin(now: Date, schedule: CheckinSchedule): Date | null {
  const check = parseTime(schedule.checkTime);
  if (check === null) return null;
  const qs = parseTime(schedule.quietStart);
  const qe = parseTime(schedule.quietEnd);
  const minute = inQuietWindow(check, qs, qe) ? qe! : check;
  const next = new Date(now);
  next.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next;
}
