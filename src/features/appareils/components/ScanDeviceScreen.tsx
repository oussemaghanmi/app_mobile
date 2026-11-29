import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { INVALID_ENROLLMENT, redeemDeviceEnrollment } from '../api';
import { startQrScan, type CameraError } from '../camera';
import { identifyDevice } from '../catalog';
import { ENROLL_PREFIX, parseQr } from '../qr';

type Outcome =
  | { kind: 'added' }
  | { kind: 'invalid' }
  | { kind: 'error' }
  | { kind: 'supported'; name: string }
  | { kind: 'unsupported' }
  | { kind: 'url'; url: string }
  | { kind: 'unknown' };

/** Patient (#137) : rattacher un appareil prêté en scannant le QR du soignant, ou identifier un modèle. */
export default function ScanDeviceScreen({ scan = startQrScan }: { scan?: typeof startQrScan }) {
  const { t } = useTranslation();
  const codeId = useId();
  const video = useRef<HTMLVideoElement>(null);
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<CameraError | null>(null);
  const [manual, setManual] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const handle = async (text: string) => {
    const content = parseQr(text);
    if (content.kind === 'enrollment') {
      try {
        await redeemDeviceEnrollment(content.token);
        setOutcome({ kind: 'added' });
      } catch (e) {
        setOutcome({ kind: (e as Error).message === INVALID_ENROLLMENT ? 'invalid' : 'error' });
      }
      return;
    }
    if (content.kind === 'device') {
      const id = identifyDevice(content);
      setOutcome(
        id.status === 'supported' ? { kind: 'supported', name: id.model.name } : { kind: 'unsupported' },
      );
      return;
    }
    // Une adresse lue n'est jamais ouverte : elle est seulement affichée.
    setOutcome(content.kind === 'url' ? { kind: 'url', url: content.url } : { kind: 'unknown' });
  };

  useEffect(() => {
    if (!scanning || !video.current) return;
    return scan(
      video.current,
      (text) => {
        setScanning(false);
        void handle(text);
      },
      (e) => {
        setScanning(false);
        setCameraError(e);
      },
    );
  }, [scanning, scan]);

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader title={t('devices.scanTitle')} subtitle={t('devices.scanSubtitle')} />

      {scanning ? (
        <div className="flex flex-col gap-2">
          <video
            ref={video}
            className="w-full rounded-2xl bg-ink"
            muted
            playsInline
            aria-label={t('devices.cameraLabel')}
          />
          <button
            className="min-h-11 rounded-xl border border-ink/40 px-4 py-3 font-medium"
            onClick={() => setScanning(false)}
          >
            {t('common.cancel')}
          </button>
        </div>
      ) : (
        <button
          className="btn"
          onClick={() => {
            setOutcome(null);
            setCameraError(null);
            setScanning(true);
          }}
        >
          {t('devices.startScan')}
        </button>
      )}
      {cameraError && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t(cameraError === 'denied' ? 'devices.cameraDenied' : 'devices.cameraUnavailable')}
        </p>
      )}

      <section className="card flex flex-col gap-2" aria-labelledby={`${codeId}-title`}>
        <h2 id={`${codeId}-title`} className="text-lg">
          {t('devices.manualTitle')}
        </h2>
        <label htmlFor={codeId} className="text-sm">
          {t('devices.manualCode')}
        </label>
        <input
          id={codeId}
          dir="ltr"
          className="input font-mono uppercase"
          value={manual}
          autoComplete="off"
          onChange={(e) => setManual(e.target.value)}
        />
        <button
          className="btn"
          disabled={!manual.trim()}
          onClick={() => void handle(ENROLL_PREFIX + manual.replace(/\s+/g, ''))}
        >
          {t('devices.addWithCode')}
        </button>
      </section>

      {outcome && (
        <p
          role={outcome.kind === 'added' || outcome.kind === 'supported' ? 'status' : 'alert'}
          className="text-sm"
        >
          {outcome.kind === 'url'
            ? t('devices.outcome.url', { url: outcome.url })
            : outcome.kind === 'supported'
              ? t('devices.outcome.supported', { name: outcome.name })
              : t(`devices.outcome.${outcome.kind}`)}
        </p>
      )}
    </div>
  );
}
