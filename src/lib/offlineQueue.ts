// File d'attente hors ligne (#139) : une action de sécurité décidée sans réseau (SOS) est gardée sur le téléphone et
// rejouée UNE seule fois au retour de la connexion. Partagée avec la surveillance des zones (#119) : ne pas dupliquer.
// Stockage local ; si le stockage est indisponible (navigation privée), la file vit en mémoire le temps de la session.

export interface QueuedAction<T = unknown> {
  id: string;
  kind: string;
  payload: T;
  createdAt: string;
}

const KEY = 'croncare.offlineQueue';
let memory: QueuedAction[] = [];

function read(): QueuedAction[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as QueuedAction[]) : memory;
  } catch {
    return memory;
  }
}

function write(items: QueuedAction[]): void {
  memory = items;
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // stockage indisponible : la copie en mémoire suffit pour la session
  }
}

/** Ajoute une action ; une action de même identifiant n'est jamais ajoutée deux fois. */
export function enqueue<T>(action: QueuedAction<T>): void {
  const items = read();
  if (!items.some((a) => a.id === action.id)) write([...items, action]);
}

export function pending(kind?: string): QueuedAction[] {
  return read().filter((a) => !kind || a.kind === kind);
}

/**
 * Rejoue les actions d'un type, dans l'ordre. Une action réussie est retirée ; un échec arrête le rejeu (réessai au
 * prochain retour du réseau). Deux rejeux simultanés ne traitent pas la même action deux fois.
 */
let flushing = false;
export async function flush<T>(
  kind: string,
  handler: (action: QueuedAction<T>) => Promise<void>,
): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let done = 0;
  try {
    for (const action of pending(kind) as QueuedAction<T>[]) {
      await handler(action);
      write(read().filter((a) => a.id !== action.id));
      done += 1;
    }
  } catch {
    // on garde l'action en tête de file
  } finally {
    flushing = false;
  }
  return done;
}

export function clearQueue(): void {
  write([]);
}
