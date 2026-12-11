import { wouldLeaveNoActiveAdmin } from './last-admin.js';
import type { UserRecord } from './user.js';

const user = (over: Partial<UserRecord>): UserRecord => ({
  id: 'u1',
  email: 'camila@vantia.lab',
  name: 'Camila',
  role: 'ADMIN',
  passwordHash: 'x',
  active: true,
  createdAt: new Date(0),
  ...over,
});

describe('wouldLeaveNoActiveAdmin', () => {
  it('flags deactivating the only active admin', () => {
    expect(wouldLeaveNoActiveAdmin(user({}), { active: false }, 0)).toBe(true);
  });

  it('flags demoting the only active admin', () => {
    expect(wouldLeaveNoActiveAdmin(user({}), { role: 'TECHNICIAN' }, 0)).toBe(
      true,
    );
  });

  it('allows it when another active admin remains', () => {
    expect(wouldLeaveNoActiveAdmin(user({}), { active: false }, 1)).toBe(false);
    expect(wouldLeaveNoActiveAdmin(user({}), { role: 'TECHNICIAN' }, 1)).toBe(
      false,
    );
  });

  it('ignores changes that keep the user an active admin', () => {
    expect(
      wouldLeaveNoActiveAdmin(user({}), { role: 'ADMIN', active: true }, 0),
    ).toBe(false);
    expect(wouldLeaveNoActiveAdmin(user({}), {}, 0)).toBe(false);
  });

  it('never blocks changes to technicians or to already inactive admins', () => {
    expect(
      wouldLeaveNoActiveAdmin(
        user({ role: 'TECHNICIAN' }),
        { active: false },
        0,
      ),
    ).toBe(false);
    expect(
      wouldLeaveNoActiveAdmin(
        user({ active: false }),
        { role: 'TECHNICIAN' },
        0,
      ),
    ).toBe(false);
  });
});
