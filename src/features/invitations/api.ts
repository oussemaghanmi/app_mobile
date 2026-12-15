import { supabase } from '@/lib/supabase';
import { ApiError, unwrap } from '@/lib/errors';
import { INVITATION_ERRORS, type Invitation, type InvitationKind } from './types';

/** Garde le code métier de l'erreur (« invalid_invitation »…) pour que l'écran affiche le bon message. */
function businessError(error: { message: string; code?: string }): ApiError {
  const known = INVITATION_ERRORS.find((e) => error.message.includes(e));
  return new ApiError(known ?? error.message, error.code);
}

/** Soignant : crée un code (affiché une seule fois). `sharePatients` : la personne invitée reçoit aussi mes patients. */
export async function createInvitation(kind: InvitationKind, sharePatients = false): Promise<string> {
  const { data, error } = await supabase.rpc('create_invitation', {
    p_kind: kind,
    p_share_patients: sharePatients,
  });
  if (error) throw businessError(error);
  if (!data) throw new ApiError('create_invitation : réponse vide');
  return data;
}

/** Tout compte patient : utilise un code ; renvoie son type (le rôle change pour un code médecin ou infirmier). */
export async function redeemInvitation(code: string): Promise<InvitationKind> {
  const { data, error } = await supabase.rpc('redeem_invitation', { p_code: code });
  if (error) throw businessError(error);
  return data as InvitationKind;
}

/** Soignant : ses codes, du plus récent au plus ancien (les policies ne renvoient que les siens). */
export async function fetchMyInvitations(): Promise<Invitation[]> {
  const rows = unwrap(
    await supabase
      .from('invitations')
      .select('id, kind, share_patients, created_at, expires_at, used_at')
      .order('created_at', { ascending: false })
      .limit(20),
  );
  return rows as Invitation[];
}

/** Soignant : retire un code qui n'a pas servi. */
export async function deleteInvitation(id: string): Promise<void> {
  unwrap(await supabase.from('invitations').delete().eq('id', id));
}
