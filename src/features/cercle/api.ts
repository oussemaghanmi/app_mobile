// Accès à Supabase pour le cercle de soins (#117) : seul fichier de la fonctionnalité qui appelle la base.
import { supabase } from '@/lib/supabase';
import { ApiError, unwrap } from '@/lib/errors';
import type { CircleLink, InviteResult, JoinResult, PendingInvitation } from './types';

export async function listCircle(): Promise<CircleLink[]> {
  const rows = unwrap(await supabase.rpc('circle_overview')) ?? [];
  return rows.map((r) => ({
    circleId: r.circle_id,
    iAmPatient: r.i_am_patient,
    otherId: r.other_id,
    firstName: r.other_first_name,
    lastName: r.other_last_name,
    status: r.status === 'revoked' ? 'revoked' : 'accepted',
    receivesAlerts: r.receives_alerts,
  }));
}

export async function listPendingInvitations(): Promise<PendingInvitation[]> {
  const rows = unwrap(
    await supabase
      .from('circle_invitations')
      .select('id, receives_alerts, expires_at')
      .is('used_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at'),
  );
  return (rows ?? []).map((r) => ({ id: r.id, receivesAlerts: r.receives_alerts, expiresAt: r.expires_at }));
}

/** Le code en clair n'existe qu'ici : la base ne garde que son empreinte, il ne sera plus jamais affiché. */
export async function createInvitation(receivesAlerts: boolean): Promise<InviteResult> {
  const { data, error } = await supabase.rpc('create_circle_invitation', {
    p_receives_alerts: receivesAlerts,
  });
  if (error) return error.message.includes('trop d') ? 'too_many' : 'error';
  if (!data) throw new ApiError('create_circle_invitation : réponse vide');
  return { code: data };
}

export async function cancelInvitation(id: string): Promise<void> {
  unwrap(await supabase.from('circle_invitations').delete().eq('id', id));
}

export async function joinCircle(code: string): Promise<JoinResult> {
  const { error } = await supabase.rpc('accept_circle_invitation', { p_code: code });
  if (!error) return 'joined';
  if (error.message.includes('invalid_invitation')) return 'invalid';
  if (error.message.includes('propre cercle')) return 'own_circle';
  return 'error';
}

/** Retire un proche : l'accès est coupé tout de suite, et un retour demande une nouvelle invitation. */
export async function revokeMember(circleId: string): Promise<void> {
  unwrap(await supabase.from('care_circle').update({ status: 'revoked' }).eq('id', circleId));
}

/** Le proche quitte le cercle d'un patient. */
export async function leaveCircle(circleId: string): Promise<void> {
  unwrap(await supabase.from('care_circle').delete().eq('id', circleId));
}
