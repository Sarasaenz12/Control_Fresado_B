import { describe, expect, it } from 'vitest';
import { findHistoricalDatesProblem } from './historical-disc.js';

describe('dates of a historical disc', () => {
  const today = '2026-12-26';
  const check = (
    status: 'IN_USE' | 'RETIRED',
    deliveredOn: string | null,
    endedOn: string | null,
  ) =>
    findHistoricalDatesProblem(status, { deliveredOn, endedOn }, today)?.code ??
    null;

  it.each([
    ['RETIRED', null, null, null],
    ['IN_USE', '2026-12-26', null, null],
    ['RETIRED', '2026-11-01', '2026-11-01', null],
    ['RETIRED', null, '2026-11-01', null],
    ['IN_USE', null, '2026-11-01', 'END_DATE_NOT_ALLOWED'],
    ['IN_USE', '2026-12-27', null, 'DATE_IN_FUTURE'],
    ['RETIRED', null, '2026-12-27', 'DATE_IN_FUTURE'],
    ['RETIRED', '2026-11-02', '2026-11-01', 'END_DATE_BEFORE_DELIVERY'],
  ] as const)('%s %s → %s: %s', (status, from, to, code) => {
    expect(check(status, from, to)).toBe(code);
  });
});
