import { revokesSessions } from './revokes-sessions.js';

const current = { role: 'TECHNICIAN', active: true } as const;

describe('revokesSessions', () => {
  it('revokes on a new password, a different role or a deactivation', () => {
    expect(revokesSessions(current, { passwordHash: 'x' })).toBe(true);
    expect(revokesSessions(current, { role: 'ADMIN' })).toBe(true);
    expect(revokesSessions(current, { active: false })).toBe(true);
  });

  it('keeps sessions when nothing sensitive changes', () => {
    expect(revokesSessions(current, {})).toBe(false);
    expect(revokesSessions(current, { role: 'TECHNICIAN' })).toBe(false);
    expect(revokesSessions(current, { active: true })).toBe(false);
    expect(
      revokesSessions({ ...current, active: false }, { active: false }),
    ).toBe(false);
  });
});
