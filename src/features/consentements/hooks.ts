import { useCallback, useEffect, useState } from 'react';
import { fetchConsent, saveConsent, type Feature } from './api';
import { readCache, writeCache } from './cache';

export interface FeatureConsent {
  enabled: boolean;
  /** false tant que l'état en base n'est pas connu : la copie locale s'affiche en attendant, sans valoir consentement. */
  ready: boolean;
  /** Dernière écriture ou lecture en erreur. */
  error: boolean;
  set: (enabled: boolean) => Promise<void>;
}

/**
 * Consentement de la personne à une fonction qui envoie un texte à un fournisseur de modèle. La base fait foi (et les Edge
 * Functions le vérifient). Donner : enregistré en base AVANT d'être actif. Retirer : effet immédiat à l'écran, puis
 * enregistré ; si l'enregistrement échoue, l'état revient à « activé » et l'erreur est signalée (on ne montre pas « retiré »
 * un consentement que la base croit encore actif).
 */
export function useFeatureConsent(patientId: string | undefined, feature: Feature): FeatureConsent {
  const [enabled, setEnabled] = useState(() => (patientId ? readCache(patientId, feature) : false));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!patientId) return;
    let alive = true;
    setReady(false);
    fetchConsent(patientId, feature)
      .then((value) => {
        if (!alive) return;
        const on = value === true;
        setEnabled(on);
        writeCache(patientId, feature, on);
        setError(false);
      })
      .catch(() => alive && setError(true)) // illisible : la copie locale reste affichée ; le serveur tranche
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [patientId, feature]);

  const set = useCallback(
    async (next: boolean) => {
      if (!patientId) return;
      setError(false);
      if (!next) setEnabled(false);
      try {
        await saveConsent(patientId, feature, next);
        if (next) setEnabled(true);
        writeCache(patientId, feature, next);
      } catch {
        setError(true);
        if (!next) setEnabled(true); // le retrait n'est pas enregistré : on ne le montre pas comme fait
      }
    },
    [patientId, feature],
  );

  return { enabled, ready, error, set };
}
