import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AsyncView } from '@/components/AsyncView';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { intlLocale } from '@/lib/format';
import * as api from '../api';
import { useCircle, usePendingInvitations } from '../hooks';
import type { CircleLink, InviteResult, JoinResult } from '../types';

type Pending = { kind: 'remove' | 'leave'; link: CircleLink } | { kind: 'cancel'; id: string } | null;

const joinErrorKey: Record<Exclude<JoinResult, 'joined'>, string> = {
  invalid: 'circle.errors.invalidCode',
  own_circle: 'circle.errors.ownCircle',
  error: 'common.error',
};

/** Cercle de soins (#117, ADR-0015) : inviter un proche, rejoindre le cercle d'un proche, retirer ou quitter. */
export default function CircleScreen() {
  const { t, i18n } = useTranslation();
  const circle = useCircle();
  const invitations = usePendingInvitations();
  const [receivesAlerts, setReceivesAlerts] = useState(true);
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [message, setMessage] = useState<{ type: 'status' | 'alert'; text: string } | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);

  const fmt = new Intl.DateTimeFormat(intlLocale(i18n.language), { dateStyle: 'medium', timeStyle: 'short' });
  const name = (l: CircleLink) => `${l.firstName} ${l.lastName}`.trim() || t('circle.someone');

  const create = async () => {
    setBusy(true);
    setMessage(null);
    setCopied(false);
    const r: InviteResult = await api.createInvitation(receivesAlerts).catch((): InviteResult => 'error');
    setBusy(false);
    if (typeof r === 'string') {
      setCode(null);
      setMessage({ type: 'alert', text: t(r === 'too_many' ? 'circle.errors.tooMany' : 'common.error') });
      return;
    }
    setCode(r.code);
    invitations.reload();
  };

  const copy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const join = async () => {
    setBusy(true);
    setMessage(null);
    const r = await api.joinCircle(joinCode).catch((): JoinResult => 'error');
    setBusy(false);
    if (r === 'joined') {
      setJoinCode('');
      setMessage({ type: 'status', text: t('circle.joined') });
      circle.reload();
    } else setMessage({ type: 'alert', text: t(joinErrorKey[r]) });
  };

  const confirm = async () => {
    if (!pending) return;
    const action = pending;
    setPending(null);
    setMessage(null);
    try {
      if (action.kind === 'cancel') await api.cancelInvitation(action.id);
      else if (action.kind === 'remove') await api.revokeMember(action.link.circleId);
      else await api.leaveCircle(action.link.circleId);
      circle.reload();
      invitations.reload();
    } catch {
      setMessage({ type: 'alert', text: t('common.error') });
    }
  };

  let dialog: { title: string; description: string; confirmLabel: string } | null = null;
  if (pending?.kind === 'cancel')
    dialog = {
      title: t('circle.cancelTitle'),
      description: t('circle.cancelText'),
      confirmLabel: t('circle.cancelInvitation'),
    };
  else if (pending) {
    const remove = pending.kind === 'remove';
    const who = { name: name(pending.link) };
    dialog = {
      title: t(remove ? 'circle.removeTitle' : 'circle.leaveTitle', who),
      description: t(remove ? 'circle.removeText' : 'circle.leaveText', who),
      confirmLabel: t(remove ? 'circle.remove' : 'circle.leave'),
    };
  }

  const rowBtn = 'btn-danger min-h-11';

  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader title={t('circle.title')} subtitle={t('circle.subtitle')} backTo="/patient/settings" />
      <p className="text-sm text-ink/80">{t('circle.intro')}</p>

      {message && (
        <p
          role={message.type}
          className={message.type === 'alert' ? 'text-sm text-terracotta-dark' : 'text-sm text-sage-dark'}
        >
          {message.text}
        </p>
      )}

      <AsyncView state={circle}>
        {(links) => {
          const mine = links.filter((l) => l.iAmPatient);
          const followed = links.filter((l) => !l.iAmPatient && l.status === 'accepted');
          return (
            <>
              <section className="card flex flex-col gap-2" aria-labelledby="circle-members">
                <h2 id="circle-members">{t('circle.members')}</h2>
                {mine.length === 0 && <p className="text-sm text-ink/70">{t('circle.noMembers')}</p>}
                <ul className="flex flex-col gap-2">
                  {mine.map((l) => (
                    <li key={l.circleId} className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{name(l)}</p>
                        <p className="text-sm text-ink/70">
                          {l.status === 'revoked'
                            ? t('circle.revoked')
                            : l.receivesAlerts
                              ? t('circle.receivesAlerts')
                              : ''}
                        </p>
                      </div>
                      {l.status === 'accepted' && (
                        <button
                          className={rowBtn}
                          aria-label={t('circle.removeLabel', { name: name(l) })}
                          onClick={() => setPending({ kind: 'remove', link: l })}
                        >
                          {t('circle.remove')}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>

              <section className="card flex flex-col gap-2" aria-labelledby="circle-following">
                <h2 id="circle-following">{t('circle.following')}</h2>
                {followed.length === 0 && <p className="text-sm text-ink/70">{t('circle.noFollowing')}</p>}
                <ul className="flex flex-col gap-2">
                  {followed.map((l) => (
                    <li key={l.circleId} className="flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate font-medium">{name(l)}</p>
                      <Link
                        to={`/patient/zones/propose/${l.otherId}`}
                        aria-label={t('zones.proposeLabel', { name: name(l) })}
                        className="flex min-h-11 items-center rounded-full border border-sage px-3 text-sm text-sage-dark"
                      >
                        {t('zones.proposeTitle')}
                      </Link>
                      <button
                        className={rowBtn}
                        aria-label={t('circle.leaveLabel', { name: name(l) })}
                        onClick={() => setPending({ kind: 'leave', link: l })}
                      >
                        {t('circle.leave')}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          );
        }}
      </AsyncView>

      <section className="card flex flex-col gap-2" aria-labelledby="circle-invite">
        <h2 id="circle-invite">{t('circle.invite')}</h2>
        <label className="flex min-h-11 items-center justify-between gap-2">
          {t('circle.inviteAlerts')}
          <input
            type="checkbox"
            className="h-5 w-5 accent-sage-dark"
            checked={receivesAlerts}
            onChange={(e) => setReceivesAlerts(e.target.checked)}
          />
        </label>
        <button className="btn" onClick={() => void create()} disabled={busy}>
          {t('circle.createCode')}
        </button>
        {code && (
          <div className="flex flex-col gap-2 rounded-xl bg-sage/10 p-3">
            <h3>{t('circle.codeTitle')}</h3>
            <p dir="ltr" className="text-center font-mono text-2xl tracking-widest" data-testid="invite-code">
              {code}
            </p>
            <p className="text-sm text-ink/80">{t('circle.codeOnce')}</p>
            <button className="btn" onClick={() => void copy()}>
              {t('circle.copy')}
            </button>
            {copied && (
              <p role="status" className="text-sm text-sage-dark">
                {t('circle.copied')}
              </p>
            )}
          </div>
        )}
        <AsyncView state={invitations} isEmpty={(d) => d.length === 0} empty="">
          {(list) => (
            <div className="flex flex-col gap-2">
              <h3>{t('circle.pending')}</h3>
              <ul className="flex flex-col gap-2">
                {list.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2 text-sm">
                    {t('circle.pendingItem', { date: fmt.format(new Date(i.expiresAt)) })}
                    <button className={rowBtn} onClick={() => setPending({ kind: 'cancel', id: i.id })}>
                      {t('circle.cancelInvitation')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </AsyncView>
      </section>

      <section className="card flex flex-col gap-2" aria-labelledby="circle-join">
        <h2 id="circle-join">{t('circle.join')}</h2>
        <p className="text-sm text-ink/80">{t('circle.joinInfo')}</p>
        <label className="flex flex-col gap-1">
          {t('circle.codeLabel')}
          <input
            className="input font-mono uppercase tracking-widest"
            dir="ltr"
            autoComplete="off"
            autoCapitalize="characters"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
          />
        </label>
        <p className="text-sm text-ink/70">{t('circle.joinHelp')}</p>
        <button className="btn" onClick={() => void join()} disabled={busy || joinCode.trim().length === 0}>
          {t('circle.joinAction')}
        </button>
      </section>

      {dialog && (
        <ConfirmDialog
          open
          title={dialog.title}
          description={dialog.description}
          confirmLabel={dialog.confirmLabel}
          onConfirm={() => void confirm()}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
