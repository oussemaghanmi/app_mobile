// Cercle de soins (#117, ADR-0015) : types de l'écran. Les lignes viennent de `circle_overview()`.
export interface CircleLink {
  circleId: string;
  /** true : cette personne est dans MON cercle ; false : je suis dans SON cercle. */
  iAmPatient: boolean;
  /** Identifiant de l'autre personne du lien (pour lui proposer une zone, #118). */
  otherId: string;
  firstName: string;
  lastName: string;
  status: 'accepted' | 'revoked';
  receivesAlerts: boolean;
}

export interface PendingInvitation {
  id: string;
  receivesAlerts: boolean;
  expiresAt: string;
}

export type JoinResult = 'joined' | 'invalid' | 'own_circle' | 'error';
export type InviteResult = { code: string } | 'too_many' | 'error';
