// Position ponctuelle pour définir une zone (#118) : une seule lecture, application ouverte, rien n'est conservé.
import { roundPosition, type LocationError, type Position } from '@/features/sos/location';

/** Rejette avec « denied » (autorisation refusée) ou « unavailable » ; jamais avec les coordonnées. */
export function getCurrentPosition(): Promise<Position> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation)
      return reject('unavailable' as LocationError);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(roundPosition(p.coords.latitude, p.coords.longitude, p.coords.accuracy)),
      (e) => reject((e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable') as LocationError),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    );
  });
}
