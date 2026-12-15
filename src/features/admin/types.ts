import type { Role } from '@/features/auth/permissions';

/** Compte vu par l'administrateur (ADR-0032) : identité et rôle seulement, aucune donnée de santé. */
export interface ManagedUser {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  role: Role;
  is_admin: boolean;
  created_at: string;
}

export const ROLES: Role[] = ['patient', 'nurse', 'doctor'];

/** Nom affiché : prénom + nom, sinon l'adresse e-mail. */
export function displayName(u: Pick<ManagedUser, 'first_name' | 'last_name' | 'email'>): string {
  const name = `${u.first_name} ${u.last_name}`.trim();
  return name || u.email;
}
