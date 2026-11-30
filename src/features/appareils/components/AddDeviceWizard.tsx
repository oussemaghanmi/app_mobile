import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import * as api from '../api';
import {
  validateCustomType,
  validateDeviceName,
  waysFor,
  type CustomTypeError,
  type DeviceNameError,
  type Way,
} from '../wizard';

type Step =
  | { kind: 'choose' }
  | { kind: 'soon'; way: Way }
  | { kind: 'manual' }
  | { kind: 'done'; name: string; type: { label: string; created: boolean } | null };

const ERROR_KEY: Record<DeviceNameError | CustomTypeError, string> = {
  name_required: 'devices.wizard.errors.nameRequired',
  name_too_long: 'devices.wizard.errors.nameTooLong',
  type_name_required: 'devices.wizard.errors.typeNameRequired',
  type_name_too_long: 'devices.wizard.errors.typeNameTooLong',
  unit_required: 'devices.wizard.errors.unitRequired',
  unit_too_long: 'devices.wizard.errors.unitTooLong',
};

/**
 * Assistant « Ajouter un appareil » (#135) : un seul parcours pour n'importe quel appareil. Les moyens dont l'adaptateur
 * n'existe pas encore sont annoncés « bientôt disponible » (aucune connexion simulée) ; la saisie à la main enregistre
 * l'appareil dans le registre. Aucune interprétation des valeurs.
 */
export default function AddDeviceWizard() {
  const { t } = useTranslation();
  const native = Capacitor.isNativePlatform();
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  const [helpOpen, setHelpOpen] = useState(false);
  const [name, setName] = useState('');
  const [custom, setCustom] = useState(false);
  const [typeName, setTypeName] = useState('');
  const [unit, setUnit] = useState('');
  const [errors, setErrors] = useState<{
    name?: DeviceNameError;
    typeName?: CustomTypeError;
    unit?: CustomTypeError;
  }>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailed(false);
    const n = validateDeviceName(name);
    const ty = custom ? validateCustomType(typeName, unit) : null;
    const next: typeof errors = {};
    if ('error' in n) next.name = n.error;
    if (ty && 'error' in ty) {
      if (ty.error === 'unit_required' || ty.error === 'unit_too_long') next.unit = ty.error;
      else next.typeName = ty.error;
    }
    setErrors(next);
    if ('error' in n || (ty && 'error' in ty)) return;
    setBusy(true);
    try {
      await api.registerDevice(n.value);
    } catch {
      setBusy(false);
      setFailed(true);
      return;
    }
    // L'appareil est enregistré : un échec du type personnalisé ne le défait pas, il est signalé à l'étape suivante.
    let type: { label: string; created: boolean } | null = null;
    if (ty && 'value' in ty) {
      try {
        await api.createCustomType(ty.value);
        type = { label: ty.value.label, created: true };
      } catch {
        type = { label: ty.value.label, created: false };
      }
    }
    setBusy(false);
    setStep({ kind: 'done', name: n.value, type });
  };

  const openManual = () => {
    setErrors({});
    setFailed(false);
    setStep({ kind: 'manual' });
  };

  const card = 'card flex min-h-14 w-full flex-col items-start gap-0.5 text-start';

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader
        title={t('devices.wizard.title')}
        subtitle={t('devices.wizard.subtitle')}
        backTo="/patient/measurements"
      />

      {step.kind === 'choose' && (
        <>
          <p className="font-medium">{t('devices.wizard.question')}</p>
          {!native && (
            <p role="note" className="rounded-xl bg-sage/10 px-3 py-2 text-sm text-ink/80">
              {t('devices.wizard.webNote')}
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {waysFor(native).map((w) => {
              const body = (
                <>
                  <span className="flex w-full items-center justify-between gap-2 font-medium">
                    {t(`devices.wizard.ways.${w.way}.title`)}
                    {!w.available && (
                      <span className="shrink-0 rounded-full bg-ink/10 px-2 py-0.5 text-xs">
                        {t('devices.wizard.soon')}
                      </span>
                    )}
                  </span>
                  <span className="text-sm text-ink/70">{t(`devices.wizard.ways.${w.way}.text`)}</span>
                </>
              );
              return (
                <li key={w.way}>
                  {w.way === 'qr' ? (
                    <Link to="/patient/devices/scan" className={card}>
                      {body}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className={card}
                      onClick={() => (w.available ? openManual() : setStep({ kind: 'soon', way: w.way }))}
                    >
                      {body}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {step.kind === 'soon' && (
        <section className="card flex flex-col gap-3" aria-labelledby="wizard-soon">
          <h2 id="wizard-soon">{t('devices.wizard.soonTitle')}</h2>
          <p className="font-medium">{t(`devices.wizard.ways.${step.way}.title`)}</p>
          <p className="text-sm text-ink/80">{t('devices.wizard.soonText')}</p>
          <button className="btn" onClick={openManual}>
            {t('devices.wizard.useManual')}
          </button>
          <button
            className="min-h-11 rounded-xl border border-ink/40 px-4 py-3 font-medium"
            onClick={() => setStep({ kind: 'choose' })}
          >
            {t('devices.wizard.back')}
          </button>
        </section>
      )}

      {step.kind === 'manual' && (
        <form
          onSubmit={submit}
          noValidate
          className="card flex flex-col gap-3"
          aria-labelledby="wizard-manual"
        >
          <h2 id="wizard-manual">{t('devices.wizard.manualTitle')}</h2>
          <div className="flex flex-col gap-1">
            <label htmlFor="wiz-name" className="text-sm font-medium">
              {t('devices.wizard.nameLabel')}
            </label>
            <input
              id="wiz-name"
              className="input min-h-11"
              autoComplete="off"
              placeholder={t('devices.wizard.namePlaceholder')}
              value={name}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? 'wiz-name-error' : undefined}
              onChange={(e) => setName(e.target.value)}
            />
            {errors.name && (
              <p id="wiz-name-error" role="alert" className="text-sm text-terracotta-dark">
                {t(ERROR_KEY[errors.name])}
              </p>
            )}
          </div>

          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              className="h-5 w-5 accent-sage-dark"
              checked={custom}
              onChange={(e) => setCustom(e.target.checked)}
            />
            {t('devices.wizard.customToggle')}
          </label>
          {custom && (
            <div className="flex flex-col gap-3 rounded-xl bg-sage/10 p-3">
              <p className="text-sm text-ink/80">{t('devices.wizard.customHelp')}</p>
              <div className="flex flex-col gap-1">
                <label htmlFor="wiz-type" className="text-sm font-medium">
                  {t('devices.wizard.customName')}
                </label>
                <input
                  id="wiz-type"
                  className="input min-h-11"
                  autoComplete="off"
                  value={typeName}
                  aria-invalid={errors.typeName ? true : undefined}
                  aria-describedby={errors.typeName ? 'wiz-type-error' : undefined}
                  onChange={(e) => setTypeName(e.target.value)}
                />
                {errors.typeName && (
                  <p id="wiz-type-error" role="alert" className="text-sm text-terracotta-dark">
                    {t(ERROR_KEY[errors.typeName])}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="wiz-unit" className="text-sm font-medium">
                  {t('devices.wizard.customUnit')}
                </label>
                <input
                  id="wiz-unit"
                  dir="ltr"
                  className="input min-h-11"
                  autoComplete="off"
                  value={unit}
                  aria-invalid={errors.unit ? true : undefined}
                  aria-describedby={errors.unit ? 'wiz-unit-error' : undefined}
                  onChange={(e) => setUnit(e.target.value)}
                />
                {errors.unit && (
                  <p id="wiz-unit-error" role="alert" className="text-sm text-terracotta-dark">
                    {t(ERROR_KEY[errors.unit])}
                  </p>
                )}
              </div>
            </div>
          )}
          {failed && (
            <p role="alert" className="text-sm text-terracotta-dark">
              {t('devices.wizard.errors.saveFailed')}
            </p>
          )}
          <button className="btn" disabled={busy}>
            {t('devices.wizard.save')}
          </button>
          <button
            type="button"
            className="min-h-11 rounded-xl border border-ink/40 px-4 py-3 font-medium"
            onClick={() => setStep({ kind: 'choose' })}
          >
            {t('devices.wizard.back')}
          </button>
        </form>
      )}

      {step.kind === 'done' && (
        <section className="card flex flex-col gap-3" aria-labelledby="wizard-done">
          <h2 id="wizard-done">{t('devices.wizard.doneTitle')}</h2>
          <p>{t('devices.wizard.doneText', { name: step.name })}</p>
          {step.type?.created && (
            <p role="status" className="text-sm text-sage-dark">
              {t('devices.wizard.typeCreated', { name: step.type.label })}
            </p>
          )}
          {step.type && !step.type.created && (
            <p role="alert" className="text-sm text-terracotta-dark">
              {t('devices.wizard.typeFailed')}
            </p>
          )}
          <Link to="/patient/measurements" className="btn text-center">
            {t('devices.wizard.enter')}
          </Link>
        </section>
      )}

      <div className="flex flex-col gap-2">
        <button
          type="button"
          className="min-h-11 self-start rounded-full border border-sage px-3 text-sm text-sage-dark"
          aria-expanded={helpOpen}
          aria-controls="wizard-help"
          onClick={() => setHelpOpen((o) => !o)}
        >
          {t('devices.wizard.helpToggle')}
        </button>
        {helpOpen && (
          <section
            id="wizard-help"
            aria-label={t('devices.wizard.helpTitle')}
            className="flex flex-col gap-2 rounded-xl bg-sage/10 p-3 text-sm"
          >
            <p>{t('devices.wizard.help1')}</p>
            <p>{t('devices.wizard.help2')}</p>
            <p>{t('devices.wizard.help3')}</p>
          </section>
        )}
      </div>
    </div>
  );
}
