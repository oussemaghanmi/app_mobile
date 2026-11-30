import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FunctionsHttpError } from '@supabase/supabase-js';
import type { Treatment } from './types';

const { invoke, rpc } = vi.hoisted(() => ({ invoke: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke }, rpc } }));
import { askExplanation, noticeAvailability } from './api';

const t = (over: Partial<Treatment> = {}): Treatment => ({
  key: 'rx1',
  prescriptionId: 'rx1',
  version: null,
  medication: 'Exemplium',
  dosage: '1 comprimé',
  timesOfDay: ['08:00:00'],
  startDate: '2026-11-01',
  endDate: null,
  kind: 'current',
  validFrom: null,
  ...over,
});

beforeEach(() => {
  invoke.mockReset();
  rpc.mockReset();
});

describe('askExplanation', () => {
  it('n’envoie que la langue, la question, l’identifiant de la prescription (et la version) : ni dosage ni nom', async () => {
    invoke.mockResolvedValue({ data: { kind: 'not_found' }, error: null });
    await askExplanation(t(), 'À quoi sert-il ?', 'fr');
    expect(invoke).toHaveBeenCalledWith('explain-treatment', {
      body: { lang: 'fr', question: 'À quoi sert-il ?', prescription_id: 'rx1' },
    });
    await askExplanation(t({ version: 3 }), 'q', 'ar');
    expect(invoke.mock.calls[1][1].body).toEqual({
      lang: 'ar',
      question: 'q',
      prescription_id: 'rx1',
      version: 3,
    });
  });
  it('erreur HTTP de la fonction : raison tirée du corps', async () => {
    const err = new FunctionsHttpError(
      new Response(JSON.stringify({ error: 'daily_limit' }), { status: 429 }),
    );
    invoke.mockResolvedValue({ data: null, error: err });
    expect(await askExplanation(t(), 'q', 'fr')).toEqual({ kind: 'error', reason: 'daily_limit' });
  });
  it('autre erreur : réseau', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    expect(await askExplanation(t(), 'q', 'fr')).toEqual({ kind: 'error', reason: 'network' });
  });
});

describe('noticeAvailability', () => {
  it('notice trouvée / absente / erreur (inconnu, jamais « absente »)', async () => {
    rpc
      .mockResolvedValueOnce({ data: [{ document_id: 'd' }], error: null })
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'x' } });
    const out = await noticeAvailability([t({ key: 'a' }), t({ key: 'b' }), t({ key: 'c' })]);
    expect(out).toEqual({ a: true, b: false, c: null });
  });
  it('ancienne version : notice de la date de sa mise en vigueur ; langue française', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await noticeAvailability([t({ key: 'x', version: 1, validFrom: '2023-06-01T10:00:00Z' })]);
    expect(rpc).toHaveBeenCalledWith('document_for', {
      p_medication: 'Exemplium',
      p_at: '2023-06-01',
      p_language: 'fr',
    });
  });
});
