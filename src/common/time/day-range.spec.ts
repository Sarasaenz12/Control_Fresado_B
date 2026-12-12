import { localDay, dayRange, isValidDay } from './day-range.js';

describe('isValidDay', () => {
  it('accepts a real calendar day only', () => {
    expect(isValidDay('2026-12-11')).toBe(true);
    for (const bad of [
      '2026-02-30',
      '2026-13-01',
      '11/12/2026',
      '2026-1-1',
      '',
    ]) {
      expect(isValidDay(bad)).toBe(false);
    }
  });
});

describe('dayRange', () => {
  it('is the 24 hours of the lab day, not of the UTC day (Bogotá is UTC-5)', () => {
    const { from, to } = dayRange('2026-12-11', 'America/Bogota');
    expect(from.toISOString()).toBe('2026-12-11T05:00:00.000Z');
    expect(to.toISOString()).toBe('2026-12-12T05:00:00.000Z');
  });
  it('a change at 21:30 Bogotá (02:30 UTC next day) belongs to the lab day', () => {
    const { from, to } = dayRange('2026-12-11', 'America/Bogota');
    const change = new Date('2026-12-12T02:30:00Z');
    expect(change >= from && change < to).toBe(true);
  });
  it('works in UTC and in a zone with daylight saving (23-hour day)', () => {
    expect(dayRange('2026-12-11', 'UTC').from.toISOString()).toBe(
      '2026-12-11T00:00:00.000Z',
    );
    const spring = dayRange('2026-03-08', 'America/New_York'); // adelanta el reloj
    expect(spring.to.getTime() - spring.from.getTime()).toBe(
      23 * 60 * 60 * 1000,
    );
    expect(spring.from.toISOString()).toBe('2026-03-08T05:00:00.000Z');
  });
});

describe('localDay', () => {
  it('is the lab day, not the UTC day (Bogotá is UTC-5)', () => {
    expect(localDay(new Date('2026-12-12T02:30:00Z'), 'America/Bogota')).toBe(
      '2026-12-11',
    );
    expect(localDay(new Date('2026-12-11T05:00:00Z'), 'America/Bogota')).toBe(
      '2026-12-11',
    );
    expect(localDay(new Date('2026-12-11T04:59:59Z'), 'America/Bogota')).toBe(
      '2026-12-10',
    );
  });
});
