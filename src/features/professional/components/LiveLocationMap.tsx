// Dernière position partagée pendant une alerte ouverte (ADR-0014) : lue seulement si le patient a consenti au
// partage, effacée par la base à la fermeture de l'alerte. Affichée à la demande ; jamais enregistrée par l'app.
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface Props {
  lat: number;
  lng: number;
  accuracyM: number | null;
}

export default function LiveLocationMap({ lat, lng, accuracyM }: Props) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current).setView([lat, lng], 16);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(m);
    L.circleMarker([lat, lng], { radius: 8, color: '#A8573A', fillColor: '#C8775A', fillOpacity: 0.9 }).addTo(
      m,
    );
    if (accuracyM && accuracyM > 0)
      L.circle([lat, lng], {
        radius: accuracyM,
        color: '#A8573A',
        fillColor: '#C8775A',
        fillOpacity: 0.15,
      }).addTo(m);
    return () => {
      m.remove();
    };
  }, [lat, lng, accuracyM]);

  return (
    <div
      ref={box}
      dir="ltr"
      role="region"
      aria-label={t('pro.safety.mapLabel')}
      className="isolate h-64 w-full overflow-hidden rounded-2xl border border-terracotta/40"
    />
  );
}
