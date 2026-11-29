// Position pendant une alerte (#139) : interface commune, implémentée ici par la géolocalisation standard de la vue
// web, pendant que l'application est ouverte (aucune position en arrière-plan). L'implémentation native (service
// d'avant-plan Android, région iOS) viendra derrière la même interface (#119, #147).

export interface Position {
  lat: number;
  lng: number;
  accuracy: number | null;
}

export type LocationError = 'denied' | 'unavailable';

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
      (p) =>
        onPosition({
          lat: Math.round(p.coords.latitude * 1e6) / 1e6,
          lng: Math.round(p.coords.longitude * 1e6) / 1e6,
          accuracy: Number.isFinite(p.coords.accuracy) ? Math.round(p.coords.accuracy) : null,
        }),
      (e) => onError(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  },
};

/** Intervalle minimal entre deux envois de position (économie de batterie et de données ; pas un réglage médical). */
export const LOCATION_SEND_INTERVAL_MS = 20_000;
