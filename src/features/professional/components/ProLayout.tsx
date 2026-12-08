import { Link, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/features/auth/AuthProvider';
import { homePathFor } from '@/features/auth/permissions';
import { Icon, type IconName } from '@/components/ui/Icon';

/** Navigation basse de l'espace soignant (même présentation que l'espace patient). */
export default function ProLayout() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const { pathname } = useLocation();
  if (!profile) return null;
  const base = homePathFor(profile.role);
  const tabs: { to: string; key: string; icon: IconName }[] = [
    { to: base, key: 'pro.nav.patients', icon: 'community' },
    { to: `${base}/agenda`, key: 'pro.nav.agenda', icon: 'calendar' },
    { to: `${base}/settings`, key: 'sections.settings', icon: 'settings' },
  ];
  // « Patients » reste actif sur la fiche d'un patient.
  const current = tabs.slice(1).find((tab) => pathname.startsWith(tab.to))?.to ?? base;
  return (
    <div className="flex min-h-full flex-col">
      <main className="flex-1 pb-24">
        <Outlet />
      </main>
      <nav
        aria-label={t('nav.main')}
        className="fixed inset-x-0 bottom-0 flex justify-around border-t border-black/5 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_12px_rgba(47,58,51,0.06)] backdrop-blur"
      >
        {tabs.map((tab) => {
          const active = tab.to === current;
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-16 min-w-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs ${active ? 'font-bold text-sage-dark' : 'text-ink/70'}`}
            >
              <span
                className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors ${active ? 'bg-sage/20' : ''}`}
              >
                <Icon name={tab.icon} className="h-6 w-6" />
              </span>
              {t(tab.key)}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
