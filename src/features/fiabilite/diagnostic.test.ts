import { describe, expect, it } from 'vitest';
import { allBlockingOk, checks, sortedChecks, type ReliabilityStatus } from './diagnostic';

const base: ReliabilityStatus = {
  notifications: true,
  exactAlarms: true,
  batteryUnrestricted: true,
  manufacturer: 'Test',
  sdk: 34,
};

describe('diagnostic de fiabilité (#141)', () => {
  it('tout est réglé : aucun problème', () => {
    expect(checks(base).every((c) => c.ok)).toBe(true);
    expect(allBlockingOk(base)).toBe(true);
  });

  it('notifications bloquées : problème bloquant, ouvre les réglages de notification', () => {
    const s = { ...base, notifications: false };
    expect(allBlockingOk(s)).toBe(false);
    expect(sortedChecks(s)[0]).toMatchObject({ id: 'notifications', ok: false, target: 'notifications' });
  });

  it('alarmes exactes refusées : bloquant', () => {
    expect(allBlockingOk({ ...base, exactAlarms: false })).toBe(false);
  });

  it('batterie optimisée : simple conseil, jamais bloquant', () => {
    const s = { ...base, batteryUnrestricted: false };
    expect(allBlockingOk(s)).toBe(true);
    expect(sortedChecks(s)[0]).toMatchObject({ id: 'battery', level: 'advised', target: 'battery' });
  });

  it('les problèmes bloquants passent avant les conseils', () => {
    const s = { ...base, batteryUnrestricted: false, exactAlarms: false };
    expect(sortedChecks(s).map((c) => c.id)).toEqual(['exactAlarms', 'battery', 'notifications']);
  });
});
