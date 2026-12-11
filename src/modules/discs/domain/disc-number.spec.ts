import {
  DISC_SERIES,
  firstSequenceOf,
  formatDiscNumber,
  nextSequence,
} from './disc-number.js';

describe('formatDiscNumber', () => {
  it.each([
    ['NUMERIC', 228, '#228'],
    ['PM', 10, 'PM10'],
    ['PM', 9, 'PM09'],
    ['J', 1, 'J01'],
    ['J', 123, 'J123'],
  ] as const)('shows %s %i as %s', (series, sequence, text) => {
    expect(formatDiscNumber(series, sequence)).toBe(text);
  });
});

describe('nextSequence', () => {
  it('starts each series at its own first number when nothing is used yet', () => {
    expect(nextSequence('NUMERIC', null)).toBe(228);
    expect(nextSequence('PM', null)).toBe(10);
    expect(nextSequence('J', null)).toBe(1);
  });

  it('is the highest used plus one once the series has started', () => {
    expect(nextSequence('NUMERIC', 240)).toBe(241);
    expect(nextSequence('PM', 12)).toBe(13);
    expect(nextSequence('J', 7)).toBe(8);
  });

  it('never goes below the first number, even if older numbers are used (history)', () => {
    expect(nextSequence('NUMERIC', 227)).toBe(228);
    expect(nextSequence('PM', 9)).toBe(10);
  });
});

describe('series', () => {
  it('lists the three series and each has a first number', () => {
    expect(DISC_SERIES).toEqual(['NUMERIC', 'PM', 'J']);
    expect(DISC_SERIES.map(firstSequenceOf)).toEqual([228, 10, 1]);
  });
});
