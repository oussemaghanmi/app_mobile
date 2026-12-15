import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { createInvitation, deleteInvitation, fetchMyInvitations } from '../api';
import { invitationStatus, type Invitation, type InvitationKind } from '../types';

/**
 * Paramètres du soignant → « Inviter » (ADR-0031). Un médecin crée un code pour un patient, un infirmier ou un médecin ;
 * un infirmier crée un code pour un patient. Le code n'est affiché qu'une fois ; seule son empreinte est en base.
 */
export function InviteSection({ userRole }: { userRole: 'doctor' | 'nurse' }) {
  const { t, i18n } = useTranslation();
  const kinds: InvitationKind[] = userRole === 'doctor' ? ['patient', 'nurse', 'doctor'] : ['patient'];
  const [kind, setKind] = useState<InvitationKind>('patient');
  const [share, setShare] = useState(true);
  const [code, setCode] = useState<{ value: string; kind: InvitationKind } | null>(null);
  const [list, setList] = useState<Invitation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [toDelete, setToDelete] = useState<Invitation | null>(null);

  const reload = useCallback(() => {
    fetchMyInvitations()
      .then(setList)
      .catch(() => setList([]));
  }, []);
  useEffect(reload, [reload]);

  const create = async () => {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const value = await createInvitation(kind, kind !== 'patient' && share);
      setCode({ value, kind });
      reload();
    } catch (e) {
      setError(
        e instanceof Error && e.message === 'too_many_invitations'
          ? 'invite.errors.tooMany'
          : 'invite.errors.generic',
      );
    } finally {
      setBusy(false);
    }
  };

  const message = code
    ? t('invite.shareText', { code: code.value, role: t(`invite.kind.${code.kind}`) })
    : '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code?.value ?? '');
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const share_ = async () => {
    try {
      await navigator.share({ title: t('app'), text: message });
    } catch {
      /* partage annulé ou indisponible : le code reste affiché */
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    try {
      await deleteInvitation(toDelete.id);
      reload();
    } catch {
      setError('invite.errors.generic');
    }
    setToDelete(null);
  };

  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' });

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="invite-title">
      <h2 id="invite-title">{t('invite.title')}</h2>
      <p className="text-sm text-ink/70">
        {t(userRole === 'doctor' ? 'invite.introDoctor' : 'invite.introNurse')}
      </p>

      {kinds.length > 1 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{t('invite.forWho')}</legend>
          {kinds.map((k) => (
            <label key={k} className="flex min-h-11 items-center gap-3">
              <input
                type="radio"
                name="invite-kind"
                className="h-5 w-5 accent-sage-dark"
                checked={kind === k}
                onChange={() => setKind(k)}
              />
              {t(`invite.kind.${k}`)}
            </label>
          ))}
        </fieldset>
      )}

      {kind !== 'patient' && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5 accent-sage-dark"
            checked={share}
            onChange={(e) => setShare(e.target.checked)}
          />
          {t('invite.sharePatients')}
        </label>
      )}

      <button type="button" className="btn min-h-11" onClick={create} disabled={busy}>
        {t('invite.create')}
      </button>
      {error && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t(error)}
        </p>
      )}

      {code && (
        <div className="flex flex-col gap-2 rounded-xl bg-sage/10 p-3" role="status">
          <p className="text-sm">{t('invite.codeFor', { role: t(`invite.kind.${code.kind}`) })}</p>
          <p className="text-center font-mono text-3xl tracking-widest text-sage-dark" dir="ltr">
            {code.value}
          </p>
          <p className="text-xs text-ink/70">{t('invite.codeHelp')}</p>
          <div className="flex gap-2">
            <button
              type="button"
              className="min-h-11 flex-1 rounded-xl border border-sage-dark bg-white px-3 py-2 font-medium text-sage-dark"
              onClick={copy}
            >
              {copied ? t('invite.copied') : t('invite.copy')}
            </button>
            {typeof navigator.share === 'function' && (
              <button
                type="button"
                className="min-h-11 flex-1 rounded-xl border border-sage-dark bg-white px-3 py-2 font-medium text-sage-dark"
                onClick={share_}
              >
                {t('invite.share')}
              </button>
            )}
          </div>
        </div>
      )}

      {list.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-medium">{t('invite.recent')}</h3>
          <ul className="flex flex-col divide-y divide-black/5">
            {list.map((inv) => {
              const status = invitationStatus(inv);
              return (
                <li key={inv.id} className="flex min-h-11 items-center justify-between gap-2 text-sm">
                  <span>
                    {t(`invite.kind.${inv.kind}`)} · {date(inv.created_at)}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={status === 'active' ? 'text-sage-dark' : 'text-ink/60'}>
                      {t(`invite.status.${status}`)}
                    </span>
                    {status === 'active' && (
                      <button
                        type="button"
                        className="min-h-11 px-2 text-terracotta-dark underline"
                        onClick={() => setToDelete(inv)}
                      >
                        {t('invite.revoke')}
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title={t('invite.revokeTitle')}
        description={t('invite.revokeText')}
        confirmLabel={t('invite.revoke')}
        onConfirm={remove}
        onCancel={() => setToDelete(null)}
      />
    </section>
  );
}
