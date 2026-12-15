import { invitationStatus } from './types';

describe('invitationStatus()', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  it('utilisé, expiré ou actif', () => {
    expect(
      invitationStatus({ used_at: '2026-12-14T10:00:00Z', expires_at: '2026-12-20T00:00:00Z' }, now),
    ).toBe('used');
    expect(invitationStatus({ used_at: null, expires_at: '2026-12-15T11:59:00Z' }, now)).toBe('expired');
    expect(invitationStatus({ used_at: null, expires_at: '2026-12-22T00:00:00Z' }, now)).toBe('active');
  });
});
