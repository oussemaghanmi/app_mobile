// Logique pure de la surveillance des zones (#119 Android, #147 iOS) : zones confiées au système et étape suivante
// du parcours. Partagée par les deux plateformes ; seule la détection native diffère.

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
  near?: { lat: number; lng: number },
): NativeZone[] {
  const valid = rows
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
    );
  return nearestZones(valid, near);
}

/** Distance en mètres entre deux points (formule de haversine, rayon terrestre moyen). */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * iOS ne surveille que 20 régions par application (#147). La base refuse déjà plus de 20 zones actives (0019) ; si
 * jamais il y en avait davantage, on garde les plus proches de la dernière position connue (bord le plus proche
 * d'abord), sinon les 20 premières. Recalculé à chaque ouverture de l'application.
 */
export function nearestZones(zones: NativeZone[], near?: { lat: number; lng: number }): NativeZone[] {
  if (zones.length <= MAX_ZONES || !near) return zones.slice(0, MAX_ZONES);
  return [...zones]
    .map((z) => ({ z, d: Math.max(0, distanceMeters(near, z) - z.radius) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, MAX_ZONES)
    .map((x) => x.z);
}

export type Step = 'foreground' | 'background' | 'ready';

/** Parcours de permission : d'abord la position pendant l'utilisation, puis « Toujours ». */
export function nextStep(s: MonitorStatus): Step {
  if (!s.foreground) return 'foreground';
  if (!s.background) return 'background';
  return 'ready';
}
