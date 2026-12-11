import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { createDeviceEnrollment } from '../api';
import type { DeviceConnection } from '../catalog';
import { enrollmentPayload } from '../qr';

const CONNECTIONS: DeviceConnection[] = ['manual', 'screen_scan', 'ble_standard'];

/** Fiche patient du soignant (#137) : prêter un appareil de la clinique par un code QR à usage unique (24 h). */
export function LendDeviceSection({ patientId }: { patientId: string }) {
  const { t } = useTranslation();
  const nameId = useId();
  const connId = useId();
  const [name, setName] = useState('');
  const [connection, setConnection] = useState<DeviceConnection>('manual');
  const [code, setCode] = useState<{ token: string; image: string } | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    setError(false);
    try {
      const token = await createDeviceEnrollment(patientId, name.trim(), connection);
      const image = await QRCode.toDataURL(enrollmentPayload(token), {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 240,
      });
      setCode({ token, image });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card flex flex-col gap-2" aria-labelledby="lend-title">
      <h2 id="lend-title" className="text-lg">
        {t('devices.lendTitle')}
      </h2>
      <p className="text-sm text-ink/80">{t('devices.lendText')}</p>
      {code ? (
        <div className="flex flex-col items-center gap-2">
          <img src={code.image} alt={t('devices.qrAlt')} width={240} height={240} />
          <p className="text-sm">{t('devices.manualCode')}</p>
          <p dir="ltr" className="font-mono text-lg tracking-widest">
            {code.token.match(/.{1,4}/g)?.join(' ')}
          </p>
          <p className="text-sm text-ink/70">{t('devices.validity')}</p>
          <button className="btn" onClick={() => setCode(null)}>
            {t('devices.another')}
          </button>
        </div>
      ) : (
        <>
          <label htmlFor={nameId} className="text-sm">
            {t('devices.name')}
          </label>
          <input
            id={nameId}
            className="input"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
          <label htmlFor={connId} className="text-sm">
            {t('devices.connection')}
          </label>
          <select
            id={connId}
            className="input"
            value={connection}
            onChange={(e) => setConnection(e.target.value as DeviceConnection)}
          >
            {CONNECTIONS.map((c) => (
              <option key={c} value={c}>
                {t(`devices.connections.${c}`)}
              </option>
            ))}
          </select>
          <button className="btn" onClick={() => void create()} disabled={busy || !name.trim()}>
            {t('devices.createCode')}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t('devices.createError')}
        </p>
      )}
    </section>
  );
}
