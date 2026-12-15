import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useIsAdmin } from '../hooks';

/** Bouton « Administration » dans les Paramètres, visible seulement pour un administrateur. */
export function AdminEntry() {
  const { t } = useTranslation();
  const isAdmin = useIsAdmin();
  if (!isAdmin) return null;
  return (
    <section className="card flex flex-col gap-2 border-s-4 border-terracotta">
      <h2>{t('admin.title')}</h2>
      <p className="text-sm text-ink/70">{t('admin.entryText')}</p>
      <Link to="/admin" className="btn text-center">
        {t('admin.open')}
      </Link>
    </section>
  );
}
