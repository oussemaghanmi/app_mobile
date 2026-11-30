// Zones de sécurité (#118, migration 0019). Le client ne lit jamais le centre d'une zone : il peut être le domicile.
export type ZoneStatus = 'proposed' | 'active' | 'disabled';

export interface Zone {
  id: string;
  patientId: string;
  name: string;
  radiusM: number;
  status: ZoneStatus;
  /** Auteur (le patient ou la personne qui propose) ; null si son compte n'existe plus. */
  createdBy: string | null;
  createdAt: string;
}

export interface NewZone {
  patientId: string;
  name: string;
  lat: number;
  lng: number;
  radiusM: number;
  /** « active » pour soi-même, « proposed » pour une autre personne (RLS). */
  status: 'active' | 'proposed';
}

export type ZoneResult = 'ok' | 'too_many_active' | 'error';

/** Bornes de la base (`radius_m between 100 and 10000`) et limite de zones actives (iOS : 20 régions). */
export const MIN_RADIUS_M = 100;
export const MAX_RADIUS_M = 10000;
