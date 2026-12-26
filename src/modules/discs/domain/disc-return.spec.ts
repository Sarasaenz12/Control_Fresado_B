import { findReturnDateProblem, statusAfterReturn } from './disc-return.js';

const deliveredOn = '2026-12-05';
const today = '2026-12-11';

describe('statusAfterReturn', () => {
  it('exhausted retires the disc; reusable makes it available again', () => {
    expect(statusAfterReturn('EXHAUSTED')).toBe('RETIRED');
    expect(statusAfterReturn('REUSABLE')).toBe('AVAILABLE');
  });
});

describe('findReturnDateProblem', () => {
  it('accepts the delivery day, a day in between and today', () => {
    for (const day of ['2026-12-05', '2026-12-08', '2026-12-11']) {
      expect(findReturnDateProblem(day, deliveredOn, today)).toBeNull();
    }
  });

  it('rejects a date before the disc was delivered', () => {
    expect(
      findReturnDateProblem('2026-12-04', deliveredOn, today),
    ).toMatchObject({
      code: 'END_DATE_BEFORE_DELIVERY',
    });
  });

  it('rejects a date in the future', () => {
    expect(
      findReturnDateProblem('2026-12-12', deliveredOn, today),
    ).toMatchObject({
      code: 'END_DATE_IN_FUTURE',
    });
  });
});
