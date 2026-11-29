// Logique pure de la surveillance des zones (#119) : zones confiées au système et étape suivante du parcours.

export interface NativeZone {
  id: string;
  lat: number;
  lng: number;
  radius: number;
}

export interface MonitorStatus {
  configured: boolean;
  zones: number;
  foreground: boolean;
  background: boolean;
}

/** Au plus 20 zones (limite de la base et d'iOS) ; valeurs numériques vérifiées, rayon de 100 m au moins. */
export const MAX_ZONES = 20;
export function toNativeZones(
  rows: { id: string; center_lat: number | string; center_lng: number | string; radius_m: number }[],
): NativeZone[] {
  return rows
    .map((r) => ({
      id: r.id,
      lat: Number(r.center_lat),
      lng: Number(r.center_lng),
      radius: Number(r.radius_m),
    }))
    .filter(
      (z) =>
        Number.isFinite(z.lat) &&
        Number.isFinite(z.lng) &&
        Math.abs(z.lat) <= 90 &&
        Math.abs(z.lng) <= 180 &&
        z.radius >= 100,
    )
    .slice(0, MAX_ZONES);
}

export type Step = 'foreground' | 'background' | 'ready';

/** Parcours de permission : d'abord la position pendant l'utilisation, puis « Toujours ». */
export function nextStep(s: MonitorStatus): Step {
  if (!s.foreground) return 'foreground';
  if (!s.background) return 'background';
  return 'ready';
}
