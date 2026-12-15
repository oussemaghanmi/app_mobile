/** Type d'un code d'invitation (0036, ADR-0031). */
export type InvitationKind = 'patient' | 'nurse' | 'doctor';

export interface Invitation {
  id: string;
  kind: InvitationKind;
  share_patients: boolean;
  created_at: string;
  expires_at: string;
  used_at: string | null;
}

/** Erreurs métier renvoyées par la base, traduites par l'écran. */
export const INVITATION_ERRORS = [
  'invalid_invitation',
  'invitation_wrong_role',
  'invitation_has_care_team',
  'too_many_invitations',
] as const;
export type InvitationError = (typeof INVITATION_ERRORS)[number];

/** État affiché d'un code : utilisé, expiré ou encore actif. */
export function invitationStatus(inv: Pick<Invitation, 'used_at' | 'expires_at'>, now = new Date()) {
  if (inv.used_at) return 'used' as const;
  return new Date(inv.expires_at) <= now ? ('expired' as const) : ('active' as const);
}
