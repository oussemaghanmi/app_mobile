// File hors ligne de « Dites votre journée » (#197) : une saisie DÉJÀ CONFIRMÉE par la personne, mais que la connexion
// perdue empêche d'enregistrer, est gardée sur le téléphone puis rejouée au retour du réseau. Jamais l'extraction (elle
// demande le modèle) : seulement l'enregistrement de ce qui a été vérifié. Une opération par entrée de file, donc une
// reprise ne refait jamais une opération déjà enregistrée ; une file PAR COMPTE, donc rien n'est jamais écrit sous le
// compte d'une autre personne connectée sur le même téléphone.
import { enqueue, flush } from '@/lib/offlineQueue';
import { executeOp } from './api';
import type { SaveOp } from './types';

/** Une saisie en file depuis plus de 7 jours n'est plus rejouée (la journée décrite est trop ancienne pour être fiable). */
export const MAX_AGE_MS = 7 * 24 * 3600_000;

export const queueKind = (patientId: string) => `voice-save:${patientId}`;

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;

/** Met les opérations en file, dans l'ordre. */
export function queueOps(patientId: string, ops: SaveOp[], now = new Date(), batch = newId()): void {
  ops.forEach((op, i) =>
    enqueue<SaveOp>({
      id: `${batch}:${i}`,
      kind: queueKind(patientId),
      payload: op,
      createdAt: now.toISOString(),
    }),
  );
}

/**
 * Rejoue la file de CE compte, dans l'ordre. Une opération réussie est retirée ; un échec arrête le rejeu (réessai au
 * prochain retour du réseau). Une opération trop ancienne est abandonnée. Renvoie le nombre d'entrées traitées.
 */
export function flushVoiceQueue(
  patientId: string,
  execute: (op: SaveOp, patientId: string) => Promise<void> = executeOp,
  now = new Date(),
): Promise<number> {
  return flush<SaveOp>(queueKind(patientId), async (a) => {
    if (now.getTime() - new Date(a.createdAt).getTime() > MAX_AGE_MS) return;
    await execute(a.payload, patientId);
  });
}
