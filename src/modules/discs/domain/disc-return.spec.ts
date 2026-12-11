import { findReturnDateProblem, statusAfterReturn } from './disc-return.js';

const delivered = new Date('2026-12-05T15:30:00Z');
const now = new Date('2026-12-11T10:00:00Z');

describe('statusAfterReturn', () => {
  it('exhausted retires the disc; reusable makes it available again', () => {
    expect(statusAfterReturn('EXHAUSTED')).toBe('RETIRED');
    expect(statusAfterReturn('REUSABLE')).toBe('AVAILABLE');
  });
});

describe('findReturnDateProblem', () => {
  it('accepts the delivery day, a day in between and today', () => {
    for (const day of ['2026-12-05', '2026-12-08', '2026-12-11']) {
      expect(findReturnDateProblem(day, delivered, now)).toBeNull();
    }
  });

  it('rejects a date before the disc was delivered', () => {
    expect(findReturnDateProblem('2026-12-04', delivered, now)).toMatchObject({
      code: 'END_DATE_BEFORE_DELIVERY',
    });
  });

  it('rejects a date in the future, tolerating one day for time zones', () => {
    expect(findReturnDateProblem('2026-12-12', delivered, now)).toBeNull();
    expect(findReturnDateProblem('2026-12-13', delivered, now)).toMatchObject({
      code: 'END_DATE_IN_FUTURE',
    });
  });
});
