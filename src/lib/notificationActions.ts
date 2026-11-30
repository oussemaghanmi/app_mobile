// Types d'actions des notifications locales (boutons), partagés par toutes les fonctions (#120, #204).
// Sur iOS, l'enregistrement REMPLACE l'ensemble des catégories : enregistrer seulement les boutons d'une fonction
// effacerait ceux des autres (par exemple « Allez-vous bien ? »). On enregistre donc toujours la liste complète,
// gardée sur le téléphone avec les derniers textes traduits.
import { LocalNotifications } from '@capacitor/local-notifications';

export interface NotificationAction {
  id: string;
  title: string;
  /** true : l'action ouvre l'application (le code de l'application ne s'exécute pas de façon fiable sinon). */
  foreground?: boolean;
}

export interface NotificationActionType {
  id: string;
  actions: NotificationAction[];
}

const KEY = 'croncare.notificationActionTypes';
let memory: Record<string, NotificationActionType> = {};

function read(): Record<string, NotificationActionType> {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...memory, ...(JSON.parse(raw) as Record<string, NotificationActionType>) } : memory;
  } catch {
    return memory;
  }
}

function write(all: Record<string, NotificationActionType>): void {
  memory = all;
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // stockage indisponible : la copie en mémoire suffit pour la session
  }
}

/** Ajoute ou met à jour un type d'actions, puis enregistre la liste complète. */
export async function registerActionType(type: NotificationActionType): Promise<void> {
  const all = { ...read(), [type.id]: type };
  write(all);
  await LocalNotifications.registerActionTypes({ types: Object.values(all) });
}

/** Pour les tests. */
export function clearActionTypes(): void {
  write({});
}
