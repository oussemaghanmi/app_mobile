import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/features/auth/AuthProvider';
import { resumePushAlerts } from './push';

/** Après la connexion, rafraîchit le jeton push si l'autorisation est déjà donnée (aucune demande ici, #116). */
export function usePushBootstrap() {
  const { profile } = useAuth();
  const { t } = useTranslation();
  const userId = profile?.id;
  useEffect(() => {
    if (!userId) return;
    void resumePushAlerts(t('alerts.channelName')).catch(() => undefined);
  }, [userId, t]);
}
