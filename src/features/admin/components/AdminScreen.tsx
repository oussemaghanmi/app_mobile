import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useAuth } from '@/features/auth/AuthProvider';
import { homePathFor, type Role } from '@/features/auth/permissions';
import { changeRole, listUsers, setAdmin } from '../api';
import { displayName, ROLES, type ManagedUser } from '../types';

type Pending = { user: ManagedUser; role: Role } | { user: ManagedUser; admin: boolean };

/**
 * Écran Administration (ADR-0032) : l'administrateur cherche un compte (créé par la personne elle-même) et lui donne
 * le rôle patient, infirmier ou médecin, ou le nomme administrateur. Chaque changement est confirmé.
 */
export default function AdminScreen() {
  const { t } = useTranslation();
  const { session, profile, refreshProfile } = useAuth();
  const myId = session?.user.id;
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  const load = useCallback((q: string) => {
    listUsers(q)
      .then((list) => {
        setUsers(list);
        setError(null);
      })
      .catch(() => setError('admin.errors.load'));
  }, []);

  useEffect(() => {
    const id = setTimeout(() => load(search), 300);
    return () => clearTimeout(id);
  }, [search, load]);

  const confirm = async () => {
    if (!pending) return;
    const { user } = pending;
    setPending(null);
    setMsg(null);
    setError(null);
    try {
      if ('role' in pending) {
        await changeRole(user.id, pending.role);
        setMsg(t('admin.roleDone', { name: displayName(user), role: t(`admin.role.${pending.role}`) }));
        if (user.id === myId) await refreshProfile();
      } else {
        await setAdmin(user.id, pending.admin);
        setMsg(t(pending.admin ? 'admin.adminGranted' : 'admin.adminRevoked', { name: displayName(user) }));
      }
      load(search);
    } catch (e) {
      setError(
        e instanceof Error && e.message === 'admin_cannot_remove_self'
          ? 'admin.errors.self'
          : 'admin.errors.generic',
      );
    }
  };

  const dialog = pending
    ? 'role' in pending
      ? {
          title: t('admin.confirmRoleTitle'),
          text: t('admin.confirmRoleText', {
            name: displayName(pending.user),
            role: t(`admin.role.${pending.role}`),
          }),
        }
      : {
          title: t(pending.admin ? 'admin.confirmGrantTitle' : 'admin.confirmRevokeTitle'),
          text: t(pending.admin ? 'admin.confirmGrantText' : 'admin.confirmRevokeText', {
            name: displayName(pending.user),
          }),
        }
    : null;

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 p-4">
      <ScreenHeader
        title={t('admin.title')}
        subtitle={t('admin.subtitle')}
        backTo={profile ? `${homePathFor(profile.role)}/settings` : '/'}
      />

      <section className="card flex flex-col gap-1 text-sm">
        <h2 className="text-base">{t('admin.howTitle')}</h2>
        <ol className="list-decimal ps-5">
          <li>{t('admin.how1')}</li>
          <li>{t('admin.how2')}</li>
          <li>{t('admin.how3')}</li>
        </ol>
      </section>

      <label className="text-sm">
        {t('admin.search')}
        <input
          className="input"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('admin.searchPlaceholder')}
        />
      </label>

      {msg && (
        <p role="status" className="text-sm text-sage-dark">
          {msg}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-terracotta-dark">
          {t(error)}
        </p>
      )}

      {users === null && !error && <p className="text-sm text-ink/70">{t('admin.loading')}</p>}
      {users?.length === 0 && <p className="text-sm text-ink/70">{t('admin.empty')}</p>}

      <ul className="flex flex-col gap-3">
        {users?.map((u) => (
          <li key={u.id} className="card flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base">{displayName(u)}</h2>
              {u.id === myId && <span className="text-xs text-ink/70">{t('admin.you')}</span>}
              {u.is_admin && (
                <span className="rounded-full bg-terracotta/15 px-2 py-0.5 text-xs text-terracotta-dark">
                  {t('admin.adminBadge')}
                </span>
              )}
            </div>
            <p className="break-all text-sm text-ink/70" dir="ltr">
              {u.email}
            </p>
            <div
              className="grid grid-cols-3 gap-2"
              role="group"
              aria-label={t('admin.roleFor', { name: displayName(u) })}
            >
              {ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={u.role === r}
                  disabled={u.role === r}
                  onClick={() => setPending({ user: u, role: r })}
                  className={`min-h-11 rounded-xl border px-2 text-sm ${u.role === r ? 'border-sage bg-sage/15 font-bold text-sage-dark' : 'border-black/10'}`}
                >
                  {t(`admin.role.${r}`)}
                </button>
              ))}
            </div>
            {!(u.is_admin && u.id === myId) && (
              <button
                type="button"
                onClick={() => setPending({ user: u, admin: !u.is_admin })}
                className="min-h-11 rounded-xl border border-black/10 px-3 text-sm"
              >
                {t(u.is_admin ? 'admin.revokeAdmin' : 'admin.grantAdmin')}
              </button>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={dialog !== null}
        title={dialog?.title ?? ''}
        description={dialog?.text ?? ''}
        confirmLabel={t('admin.confirm')}
        danger={false}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
      />
    </main>
  );
}
