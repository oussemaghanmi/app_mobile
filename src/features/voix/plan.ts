import type { SaveOp } from './types';

export interface PlanOutcome {
  /** Nombre d'opérations terminées (à reprendre à partir de là en cas d'échec : jamais deux fois la même). */
  done: number;
  failed: boolean;
}

/** Exécute les opérations dans l'ordre, à partir de `from`, et s'arrête à la première erreur. */
export async function runPlan(
  ops: SaveOp[],
  execute: (op: SaveOp) => Promise<void>,
  from = 0,
): Promise<PlanOutcome> {
  let done = from;
  for (const op of ops.slice(from)) {
    try {
      await execute(op);
    } catch {
      return { done, failed: true };
    }
    done += 1;
  }
  return { done, failed: false };
}
