// Consentement à « Dites votre journée » (#197), enregistré sur l'appareil, par compte, **désactivé par défaut**. Le texte de
// la phrase part vers un service d'intelligence artificielle : rien n'est envoyé sans ce consentement. Stockage
// indisponible : la fonction reste éteinte. (Horodatage en base comme les autres consentements : non fait dans cette tranche.)
const key = (patientId: string) => `croncare.voice.${patientId}.enabled`;

export function voiceEnabled(patientId: string): boolean {
  try {
    return localStorage.getItem(key(patientId)) === '1';
  } catch {
    return false;
  }
}

export function setVoiceEnabled(patientId: string, enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(key(patientId), '1');
    else localStorage.removeItem(key(patientId));
  } catch {
    // stockage indisponible : le réglage ne sera pas retenu (la fonction reste éteinte)
  }
}
