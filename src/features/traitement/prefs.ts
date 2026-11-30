// Consentement à « Mon traitement expliqué » (#201), enregistré sur l'appareil, par compte, **désactivé par défaut** :
// la fonction envoie la question et la notice à un fournisseur de modèle. Stockage indisponible : la fonction reste éteinte.
const key = (patientId: string) => `croncare.explain.${patientId}.enabled`;

export function explainEnabled(patientId: string): boolean {
  try {
    return localStorage.getItem(key(patientId)) === '1';
  } catch {
    return false;
  }
}

export function setExplainEnabled(patientId: string, enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(key(patientId), '1');
    else localStorage.removeItem(key(patientId));
  } catch {
    // stockage indisponible : le réglage ne sera pas retenu (la fonction reste éteinte)
  }
}
