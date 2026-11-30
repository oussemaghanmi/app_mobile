// Position pendant une alerte (#139) : interface commune, implémentée ici par la géolocalisation standard de la vue
// web, pendant que l'application est ouverte (aucune position en arrière-plan). Sur Android installé, le service
// d'avant-plan natif prend le relais derrière la même interface (nativeLocation.ts) ; iOS : #147.

export interface Position {
  lat: number;
  lng: number;
  accuracy: number | null;
}

export type LocationError = 'denied' | 'unavailable';

/** Arrondi à 6 décimales (~10 cm) et précision entière : rien de plus fin que nécessaire n'est envoyé. */
export const roundPosition = (lat: number, lng: number, accuracy: number | null): Position => ({
  lat: Math.round(lat * 1e6) / 1e6,
  lng: Math.round(lng * 1e6) / 1e6,
  accuracy: accuracy !== null && Number.isFinite(accuracy) ? Math.round(accuracy) : null,
});

export interface LocationProvider {
  /** Démarre le suivi ; renvoie une fonction d'arrêt. */
  start(onPosition: (p: Position) => void, onError: (e: LocationError) => void): () => void;
}

export const webLocationProvider: LocationProvider = {
  start(onPosition, onError) {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onError('unavailable');
      return () => {};
    }
    const id = navigator.geolocation.watchPosition(
      (p) => onPosition(roundPosition(p.coords.latitude, p.coords.longitude, p.coords.accuracy)),
      (e) => onError(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  },
};

/** Intervalle minimal entre deux envois de position (économie de batterie et de données ; pas un réglage médical). */
export const LOCATION_SEND_INTERVAL_MS = 20_000;
