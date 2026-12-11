// Copie locale de l'état du consentement (affichage immédiat, et hors connexion). La BASE fait foi : au chargement, son
// état remplace la copie ; une copie « activé » sans ligne en base (ancien réglage de l'appareil) n'est pas un consentement.
import type { Feature } from './api';

const key = (patientId: string, feature: Feature) => `croncare.consent.${patientId}.${feature}`;

export function readCache(patientId: string, feature: Feature): boolean {
  try {
    return localStorage.getItem(key(patientId, feature)) === '1';
  } catch {
    return false;
  }
}

export function writeCache(patientId: string, feature: Feature, enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(key(patientId, feature), '1');
    else localStorage.removeItem(key(patientId, feature));
  } catch {
    // stockage indisponible : la copie ne sera pas retenue, l'état en base reste la référence
  }
}
