// Carte pour placer le centre d'une zone (#118, ADR-0026). Affichée seulement à la demande : les tuiles viennent
// d'OpenStreetMap, qui reçoit donc la région affichée. Le centre choisi reste en mémoire, jamais journalisé.
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { initialView, type LatLng } from '../map';

interface Props {
  /** Centre déjà choisi (position actuelle ou clic précédent), sinon la carte s'ouvre sur Tunis. */
  center: LatLng | null;
  radiusM: number;
  onPick: (p: LatLng) => void;
}

export default function ZoneMapPicker({ center, radiusM, onPick }: Props) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const circle = useRef<L.Circle | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    if (!box.current) return;
    const view = initialView(center);
    const m = L.map(box.current, { zoomControl: true }).setView([view.lat, view.lng], view.zoom);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => pick.current({ lat: e.latlng.lat, lng: e.latlng.lng }));
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
      circle.current = null;
    };
    // La carte est créée une fois ; le cercle suit le centre et le rayon ci-dessous.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!center) {
      circle.current?.remove();
      circle.current = null;
      return;
    }
    const radius = Number.isFinite(radiusM) && radiusM > 0 ? radiusM : 0;
    if (circle.current) circle.current.setLatLng([center.lat, center.lng]).setRadius(radius);
    else
      circle.current = L.circle([center.lat, center.lng], {
        radius,
        color: '#4A6B4E',
        fillColor: '#7A9E7E',
        fillOpacity: 0.25,
      }).addTo(m);
  }, [center, radiusM]);

  return (
    <div
      ref={box}
      dir="ltr"
      role="region"
      aria-label={t('zones.mapLabel')}
      className="isolate h-72 w-full overflow-hidden rounded-2xl border border-sage/40"
    />
  );
}
