import { nextAttemptAt } from './retry.js';

const NOW = new Date('2026-12-12T10:00:00Z');

describe('nextAttemptAt', () => {
  it('backs off: 1, 2, 4 minutes… and never past one hour', () => {
    const mins = [1, 2, 3, 4, 8, 20].map(
      (attempts) =>
        (nextAttemptAt(NOW, attempts).getTime() - NOW.getTime()) / 60_000,
    );
    expect(mins).toEqual([1, 2, 4, 8, 60, 60]);
  });
});
