import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ZoneForm } from './ZoneForm';

/** Proposer une zone à un patient (#118) : proche du cercle ou soignant affecté. Le patient l'acceptera ou la refusera. */
export function ProposeZoneSection({ patientId, name }: { patientId: string; name?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <section className="card flex flex-col gap-2" aria-labelledby="propose-zone-title">
      <h2 id="propose-zone-title">{t('zones.proposeTitle')}</h2>
      {name && <p className="text-sm text-ink/70">{t('zones.proposeFor', { name })}</p>}
      {sent && (
        <p role="status" className="text-sm text-sage-dark">
          {t('zones.proposeSent')}
        </p>
      )}
      {open ? (
        <ZoneForm
          patientId={patientId}
          mode="propose"
          onDone={() => {
            setOpen(false);
            setSent(true);
          }}
        />
      ) : (
        <button
          className="btn"
          onClick={() => {
            setSent(false);
            setOpen(true);
          }}
        >
          {t('zones.proposeTitle')}
        </button>
      )}
    </section>
  );
}
