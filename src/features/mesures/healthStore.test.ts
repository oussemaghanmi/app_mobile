import { describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web' }, registerPlugin: () => ({}) }));

import { currentHealthStore } from './healthStore';
import { toRows } from './healthImport';

describe('magasin de santé selon la plateforme (#124, #148)', () => {
  it('Android → Health Connect ; iOS → Apple Santé ; navigateur → rien', () => {
    expect(currentHealthStore('android')?.source).toBe('health_connect');
    expect(currentHealthStore('ios')?.source).toBe('health_kit');
    expect(currentHealthStore('web')).toBeNull();
  });

  it('Apple Santé : même conversion, source health_kit ; tension à deux valeurs', () => {
    const { rows } = toRows(
      [
        {
          type: 'blood_pressure',
          id: 'UUID-1',
          origin: 'com.example.omron',
          time: '2026-11-30T08:00:00Z',
          value1: 121,
          value2: 78,
          unit: 'mmHg',
        },
      ],
      'health_kit',
      [{ code: 'blood_pressure', valueCount: 2, units: ['mmHg'] }],
      new Set(),
      new Date('2026-11-30T12:00:00Z'),
    );
    expect(rows).toEqual([
      expect.objectContaining({
        source: 'health_kit',
        value_1: 121,
        value_2: 78,
        source_ref: 'com.example.omron:UUID-1',
      }),
    ]);
  });
});
