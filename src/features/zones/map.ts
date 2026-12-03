// Vue de départ de la carte des zones (#118, ADR-0026). Sans position connue : Tunis, vue de la ville.
export interface LatLng {
  lat: number;
  lng: number;
}

export const DEFAULT_CENTER: LatLng = { lat: 36.8065, lng: 10.1815 };

export function initialView(center: LatLng | null): LatLng & { zoom: number } {
  return center ? { ...center, zoom: 16 } : { ...DEFAULT_CENTER, zoom: 12 };
}
