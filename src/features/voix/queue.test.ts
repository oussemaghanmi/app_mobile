import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('./api', () => ({ executeOp: vi.fn() }));
import { clearQueue, pending } from '@/lib/offlineQueue';
import { flushVoiceQueue, MAX_AGE_MS, queueKind, queueOps } from './queue';
import type { SaveOp } from './types';

const ops: SaveOp[] = [
  { kind: 'symptom', pain: 5, stools: 3, notes: null },
  { kind: 'mood', mood: 4 },
  { kind: 'intake', id: 'i1', status: 'taken' },
];

beforeEach(() => {
  localStorage.clear();
  clearQueue();
});

describe('file hors ligne de « Dites votre journée »', () => {
  it('une entrée par opération, dans l’ordre, pour CE compte', () => {
    queueOps('p1', ops, new Date('2026-12-01T10:00:00Z'), 'b');
    const items = pending(queueKind('p1'));
    expect(items.map((a) => a.id)).toEqual(['b:0', 'b:1', 'b:2']);
    expect(items.map((a) => (a.payload as SaveOp).kind)).toEqual(['symptom', 'mood', 'intake']);
  });
  it('rejoue dans l’ordre, retire chaque opération réussie, avec le compte de la file', async () => {
    queueOps('p1', ops);
    const seen: Array<[string, string]> = [];
    const done = await flushVoiceQueue('p1', async (op, patient) => void seen.push([op.kind, patient]));
    expect(done).toBe(3);
    expect(seen).toEqual([
      ['symptom', 'p1'],
      ['mood', 'p1'],
      ['intake', 'p1'],
    ]);
    expect(pending(queueKind('p1'))).toEqual([]);
  });
  it('un échec arrête le rejeu et garde le reste ; la reprise ne refait PAS ce qui est enregistré', async () => {
    queueOps('p1', ops);
    const first: string[] = [];
    await flushVoiceQueue('p1', async (op) => {
      if (op.kind === 'mood') throw new Error('boom');
      first.push(op.kind);
    });
    expect(first).toEqual(['symptom']);
    expect(pending(queueKind('p1')).map((a) => (a.payload as SaveOp).kind)).toEqual(['mood', 'intake']);
    const second: string[] = [];
    await flushVoiceQueue('p1', async (op) => void second.push(op.kind));
    expect(second).toEqual(['mood', 'intake']);
    expect(pending(queueKind('p1'))).toEqual([]);
  });
  it('jamais le compte d’une autre personne : sa file n’est ni lue ni rejouée', async () => {
    queueOps('p1', ops);
    const execute = vi.fn(async () => undefined);
    expect(await flushVoiceQueue('p2', execute)).toBe(0);
    expect(execute).not.toHaveBeenCalled();
    expect(pending(queueKind('p1'))).toHaveLength(3);
  });
  it('deux rejeux de suite ne répètent rien', async () => {
    queueOps('p1', ops);
    const execute = vi.fn(async () => undefined);
    await flushVoiceQueue('p1', execute);
    await flushVoiceQueue('p1', execute);
    expect(execute).toHaveBeenCalledTimes(3);
  });
  it('une saisie en file depuis plus de 7 jours est abandonnée, pas rejouée', async () => {
    const old = new Date(Date.now() - MAX_AGE_MS - 60_000);
    queueOps('p1', [ops[1]], old, 'old');
    const execute = vi.fn(async () => undefined);
    await flushVoiceQueue('p1', execute);
    expect(execute).not.toHaveBeenCalled();
    expect(pending(queueKind('p1'))).toEqual([]);
  });
  it('mêmes opérations remises deux fois avec le même lot : jamais en double', () => {
    queueOps('p1', ops, new Date(), 'same');
    queueOps('p1', ops, new Date(), 'same');
    expect(pending(queueKind('p1'))).toHaveLength(3);
  });
});
