import { supabase } from '@/lib/supabase';
import { ApiError } from '@/lib/errors';
import type { Role } from '@/features/auth/permissions';
import type { ManagedUser } from './types';

/** Le compte connecté est-il administrateur ? (L'interface s'adapte ; la base vérifie à chaque appel.) */
export async function fetchIsAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_admin');
  if (error) throw new ApiError(error.message, error.code);
  return data === true;
}

/** Admin : comptes filtrés par nom ou e-mail (200 au plus, du plus récent au plus ancien). */
export async function listUsers(search = ''): Promise<ManagedUser[]> {
  const { data, error } = await supabase.rpc('manage_list_users', { p_search: search });
  if (error) throw new ApiError(error.message, error.code);
  return (data ?? []) as ManagedUser[];
}

/** Admin : donne un rôle (patient, infirmier, médecin) à un compte. */
export async function changeRole(userId: string, role: Role): Promise<void> {
  const { error } = await supabase.rpc('manage_change_role', { p_user: userId, p_role: role });
  if (error) throw new ApiError(error.message, error.code);
}

/** Admin : nomme ou retire un administrateur (impossible de se retirer soi-même). */
export async function setAdmin(userId: string, admin: boolean): Promise<void> {
  const { error } = await supabase.rpc('manage_set_admin', { p_user: userId, p_admin: admin });
  if (error)
    throw new ApiError(
      error.message.includes('admin_cannot_remove_self') ? 'admin_cannot_remove_self' : error.message,
      error.code,
    );
}
