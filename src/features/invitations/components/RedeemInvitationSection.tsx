import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthProvider';
import { homePathFor } from '@/features/auth/permissions';
import { redeemInvitation } from '../api';
import { INVITATION_ERRORS, type InvitationError } from '../types';

const ERROR_KEYS: Record<InvitationError, string> = {
  invalid_invitation: 'invite.errors.invalid',
  invitation_wrong_role: 'invite.errors.wrongRole',
  invitation_has_care_team: 'invite.errors.hasCareTeam',
  too_many_invitations: 'invite.errors.tooMany',
};

/**
 * Paramètres du patient → « J'ai un code d'invitation » (ADR-0031). Un code « patient » relie le compte au soignant
 * qui l'a créé ; un code « médecin » ou « infirmier » transforme le compte (encore sans équipe soignante) en compte
 * soignant, puis ouvre l'espace soignant.
 */
export function RedeemInvitationSection() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { refreshProfile } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linked, setLinked] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setError(null);
    setLinked(false);
    try {
      const kind = await redeemInvitation(code);
      await refreshProfile();
      setCode('');
      if (kind === 'patient') setLinked(true);
      else navigate(homePathFor(kind), { replace: true });
    } catch (err) {
      const known = INVITATION_ERRORS.find((k) => err instanceof Error && err.message === k);
      setError(known ? ERROR_KEYS[known] : 'invite.errors.generic');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card flex flex-col gap-2" aria-labelledby="redeem-title">
      <h2 id="redeem-title">{t('invite.redeemTitle')}</h2>
      <p className="text-sm text-ink/70">{t('invite.redeemIntro')}</p>
      <form onSubmit={submit} className="flex flex-col gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t('invite.codeLabel')}
          <input
            className="input font-mono uppercase tracking-widest"
            dir="ltr"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            placeholder="ABCD-EFGH"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={12}
          />
        </label>
        <button type="submit" className="btn" disabled={busy || !code.trim()}>
          {t('invite.redeem')}
        </button>
      </form>
      {linked && (
        <p role="status" className="rounded-xl bg-sage/15 p-3 text-sm text-sage-dark">
          {t('invite.linked')}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t(error)}
        </p>
      )}
    </section>
  );
}
