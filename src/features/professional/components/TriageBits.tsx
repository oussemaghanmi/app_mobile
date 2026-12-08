import { useTranslation } from 'react-i18next';
import type { Level, Reason } from '../triage';

const BADGE: Record<Level, string> = {
  urgent: 'bg-terracotta-dark text-white',
  watch: 'bg-terracotta/15 text-terracotta-dark',
  stable: 'bg-sage/20 text-sage-dark',
};

/** Niveau de tri (texte visible, jamais seulement la couleur). */
export function LevelBadge({ level }: { level: Level }) {
  const { t } = useTranslation();
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${BADGE[level]}`}>
      {t(`pro.triage.level.${level}`)}
    </span>
  );
}

/** Raisons du tri, en pastilles. */
export function ReasonChips({ reasons }: { reasons: Reason[] }) {
  const { t } = useTranslation();
  if (!reasons.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t('pro.triage.reasons')}>
      {reasons.map((r) => (
        <li key={r} className="rounded-full bg-terracotta/10 px-2.5 py-0.5 text-xs text-terracotta-dark">
          {t(`pro.triage.reason.${r}`)}
        </li>
      ))}
    </ul>
  );
}
