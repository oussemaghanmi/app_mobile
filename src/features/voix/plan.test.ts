import { runPlan } from './plan';
import type { SaveOp } from './types';

const ops: SaveOp[] = [
  { kind: 'symptom', pain: 5, stools: 3, notes: null },
  { kind: 'mood', mood: 4 },
  { kind: 'intake', id: 'i1', status: 'taken' },
];

describe('runPlan', () => {
  it('exécute tout dans l’ordre', async () => {
    const seen: string[] = [];
    const out = await runPlan(ops, async (o) => void seen.push(o.kind));
    expect(seen).toEqual(['symptom', 'mood', 'intake']);
    expect(out).toEqual({ done: 3, failed: false });
  });
  it('s’arrête à la première erreur, sans exécuter la suite', async () => {
    const seen: string[] = [];
    const out = await runPlan(ops, async (o) => {
      if (o.kind === 'mood') throw new Error('boom');
      seen.push(o.kind);
    });
    expect(seen).toEqual(['symptom']);
    expect(out).toEqual({ done: 1, failed: true });
  });
  it('reprise : repart là où on s’est arrêté, sans refaire ce qui est enregistré (pas de doublon)', async () => {
    const seen: string[] = [];
    const out = await runPlan(ops, async (o) => void seen.push(o.kind), 1);
    expect(seen).toEqual(['mood', 'intake']);
    expect(out).toEqual({ done: 3, failed: false });
  });
  it('aucune opération : rien à faire', async () => {
    expect(await runPlan([], async () => undefined)).toEqual({ done: 0, failed: false });
  });
});
