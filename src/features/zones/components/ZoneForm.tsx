import { lazy, Suspense, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import * as api from '../api';
import { roundPosition } from '@/features/sos/location';
import { getCurrentPosition } from '../position';
import { MAX_RADIUS_M, MIN_RADIUS_M } from '../types';

type Place = 'idle' | 'locating' | 'ok' | 'picked' | 'denied' | 'unavailable';

// Chargée à la demande : la bibliothèque de carte n'alourdit pas le reste de l'application.
const ZoneMapPicker = lazy(() => import('./ZoneMapPicker'));

interface Props {
  patientId: string;
  /** « own » : le patient crée sa zone (active) ; « propose » : un proche ou un soignant la propose. */
  mode: 'own' | 'propose';
  onDone: () => void;
}

const PRESETS = [100, 200, 500, 1000];

/**
 * Définition d'une zone (#118) à partir de la position actuelle ou d'un point choisi sur la carte (ADR-0026).
 * Les coordonnées restent en mémoire : jamais affichées en chiffres ni journalisées.
 */
export function ZoneForm({ patientId, mode, onDone }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [radius, setRadius] = useState('200');
  const [place, setPlace] = useState<Place>('idle');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const radiusM = Number(radius);
  const radiusOk = Number.isInteger(radiusM) && radiusM >= MIN_RADIUS_M && radiusM <= MAX_RADIUS_M;
  const range = { min: MIN_RADIUS_M, max: MAX_RADIUS_M };

  const locate = async () => {
    setPlace('locating');
    setError(null);
    try {
      const p = await getCurrentPosition();
      setCoords({ lat: p.lat, lng: p.lng });
      setPlace('ok');
    } catch (e) {
      setCoords(null);
      setPlace(e === 'denied' ? 'denied' : 'unavailable');
    }
  };

  const pickOnMap = (p: { lat: number; lng: number }) => {
    const r = roundPosition(p.lat, p.lng, null);
    setCoords({ lat: r.lat, lng: r.lng });
    setPlace('picked');
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!radiusOk) return setError(t('zones.radiusError', range));
    if (!coords) return setError(t('zones.needPosition'));
    setBusy(true);
    const r = await api
      .createZone({
        patientId,
        name: name.trim(),
        ...coords,
        radiusM,
        status: mode === 'own' ? 'active' : 'proposed',
      })
      .catch(() => 'error' as const);
    setBusy(false);
    if (r === 'ok') return onDone();
    setError(t(r === 'too_many_active' ? 'zones.errors.tooManyActive' : 'common.error'));
  };

  const failure =
    place === 'denied'
      ? 'zones.positionDenied'
      : place === 'unavailable'
        ? 'zones.positionUnavailable'
        : null;

  return (
    <form onSubmit={submit} noValidate className="card flex flex-col gap-3">
      {mode === 'propose' && <p className="text-sm text-ink/80">{t('zones.proposeHelp')}</p>}
      <label className="flex flex-col gap-1">
        {t('zones.name')}
        <input
          required
          maxLength={60}
          className="input min-h-11"
          placeholder={t('zones.namePlaceholder')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="flex flex-col gap-1">
        <label htmlFor="zone-radius">{t('zones.radius')}</label>
        <input
          id="zone-radius"
          type="number"
          inputMode="numeric"
          min={MIN_RADIUS_M}
          max={MAX_RADIUS_M}
          step={50}
          className="input min-h-11"
          value={radius}
          onChange={(e) => setRadius(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((m) => (
            <button
              key={m}
              type="button"
              className="min-h-11 rounded-full border border-sage px-3 text-sage-dark"
              onClick={() => setRadius(String(m))}
            >
              {m} m
            </button>
          ))}
        </div>
        <p className="text-sm text-ink/70">{t('zones.radiusHelp', range)}</p>
      </div>
      <button type="button" className="btn" onClick={() => void locate()} disabled={place === 'locating'}>
        {t('zones.useHere')}
      </button>
      {place === 'locating' && (
        <p role="status" className="text-sm text-ink/70">
          {t('zones.locating')}
        </p>
      )}
      {place === 'ok' && (
        <p role="status" className="text-sm text-sage-dark">
          {t('zones.positionOk')}
        </p>
      )}
      <button
        type="button"
        className="min-h-11 rounded-xl border border-sage-dark px-4 text-sage-dark"
        aria-expanded={showMap}
        onClick={() => setShowMap((v) => !v)}
      >
        {t(showMap ? 'zones.hideMap' : 'zones.pickOnMap')}
      </button>
      {showMap && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-ink/70">{t('zones.mapHelp')}</p>
          <Suspense fallback={<p className="text-sm text-ink/70">{t('zones.mapLoading')}</p>}>
            <ZoneMapPicker center={coords} radiusM={radiusOk ? radiusM : 0} onPick={pickOnMap} />
          </Suspense>
          <p className="text-xs text-ink/70">{t('zones.mapPrivacy')}</p>
        </div>
      )}
      {place === 'picked' && (
        <p role="status" className="text-sm text-sage-dark">
          {t('zones.mapPicked')}
        </p>
      )}
      {failure && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t(failure)}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {error}
        </p>
      )}
      <button className="btn" disabled={busy}>
        {t(mode === 'own' ? 'zones.save' : 'zones.proposeSend')}
      </button>
    </form>
  );
}
