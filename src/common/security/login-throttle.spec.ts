import { LoginThrottle } from './login-throttle.js';

const MINUTE = 60_000;

/** Reloj controlable para no depender del tiempo real. */
function setup() {
  let now = 1_000_000;
  const throttle = new LoginThrottle({
    maxFailures: 3,
    lockMs: 15 * MINUTE,
    now: () => now,
  });
  return {
    throttle,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('LoginThrottle', () => {
  it('does not lock an account that has not failed too often', () => {
    const { throttle } = setup();
    throttle.recordFailure('camila@vantia.lab');
    throttle.recordFailure('camila@vantia.lab');
    expect(throttle.lockedForMs('camila@vantia.lab')).toBe(0);
  });

  it('locks the account after reaching the maximum failures', () => {
    const { throttle } = setup();
    for (let i = 0; i < 3; i++) throttle.recordFailure('camila@vantia.lab');
    expect(throttle.lockedForMs('camila@vantia.lab')).toBe(15 * MINUTE);
  });

  it('counts down the remaining lock time and unlocks afterwards', () => {
    const { throttle, advance } = setup();
    for (let i = 0; i < 3; i++) throttle.recordFailure('camila@vantia.lab');
    advance(10 * MINUTE);
    expect(throttle.lockedForMs('camila@vantia.lab')).toBe(5 * MINUTE);
    advance(5 * MINUTE);
    expect(throttle.lockedForMs('camila@vantia.lab')).toBe(0);
  });

  it('starts counting from zero after a lock expires', () => {
    const { throttle, advance } = setup();
    for (let i = 0; i < 3; i++) throttle.recordFailure('camila@vantia.lab');
    advance(15 * MINUTE);
    throttle.recordFailure('camila@vantia.lab');
    expect(throttle.lockedForMs('camila@vantia.lab')).toBe(0);
  });

  it('forgets the failures after a successful login', () => {
    const { throttle } = setup();
    throttle.recordFailure('camila@vantia.lab');
    throttle.recordFailure('camila@vantia.lab');
    throttle.reset('camila@vantia.lab');
    throttle.recordFailure('camila@vantia.lab');
    expect(throttle.lockedForMs('camila@vantia.lab')).toBe(0);
  });

  it('tracks each email separately and ignores letter case', () => {
    const { throttle } = setup();
    for (let i = 0; i < 3; i++) throttle.recordFailure('Camila@Vantia.lab');
    expect(throttle.lockedForMs('camila@vantia.lab')).toBe(15 * MINUTE);
    expect(throttle.lockedForMs('edgar@vantia.lab')).toBe(0);
  });
});
