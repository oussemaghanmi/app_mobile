// Réglages de « Changement par rapport à votre habitude » (#166), enregistrés sur l'appareil, par compte : ils ne
// quittent pas le téléphone et ne demandent aucune donnée en base. Stockage indisponible (navigation privée, données
// effacées) : la fonction reste activée et aucune date n'est mémorisée ; jamais d'erreur.
const key = (patientId: string, name: 'enabled' | 'lastShown') => `croncare.habit.${patientId}.${name}`;

export function habitEnabled(patientId: string): boolean {
  try {
    return localStorage.getItem(key(patientId, 'enabled')) !== '0';
  } catch {
    return true;
  }
}

export function setHabitEnabled(patientId: string, enabled: boolean): void {
  try {
    if (enabled) localStorage.removeItem(key(patientId, 'enabled'));
    else localStorage.setItem(key(patientId, 'enabled'), '0');
  } catch {
    // stockage indisponible : le réglage ne sera pas retenu
  }
}

export function readLastShown(patientId: string): string | null {
  try {
    return localStorage.getItem(key(patientId, 'lastShown'));
  } catch {
    return null;
  }
}

export function writeLastShown(patientId: string, day: string): void {
  try {
    localStorage.setItem(key(patientId, 'lastShown'), day);
  } catch {
    // stockage indisponible : le signal pourra réapparaître plus tôt, sans danger
  }
}
