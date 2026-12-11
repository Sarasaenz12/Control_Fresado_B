import { addBusinessDays, dueDay, isWeekday, localDay } from './due-date.js';

// 2026-12-11 es viernes.
describe('localDay', () => {
  it('uses the laboratory time zone, not UTC', () => {
    // 03:00 UTC del viernes = jueves 22:00 en Bogotá
    expect(localDay(new Date('2026-12-11T03:00:00Z'), 'America/Bogota')).toBe(
      '2026-12-10',
    );
    expect(localDay(new Date('2026-12-11T03:00:00Z'), 'UTC')).toBe(
      '2026-12-11',
    );
  });
});

describe('addBusinessDays', () => {
  it.each([
    ['2026-12-11', 1, '2026-12-14'], // viernes +1 = lunes
    ['2026-12-11', 3, '2026-12-16'], // viernes +3 = miércoles
    ['2026-12-14', 3, '2026-12-17'], // lunes +3 = jueves
    ['2026-12-12', 1, '2026-12-14'], // sábado +1 = lunes
    ['2026-12-13', 3, '2026-12-16'], // domingo +3 = miércoles
    ['2026-12-31', 1, '2027-01-01'], // cruza de año
  ])('%s + %i business days = %s', (start, n, expected) => {
    expect(addBusinessDays(start, n)).toBe(expected);
  });

  it('accepts a configurable calendar (holidays can be added later)', () => {
    const holiday = (day: string) => day !== '2026-12-14' && isWeekday(day);
    expect(addBusinessDays('2026-12-11', 1, holiday)).toBe('2026-12-15');
  });
});

describe('dueDay', () => {
  it('Normal is three business days and Prime one, counted from the laboratory day of reception', () => {
    const friday = new Date('2026-12-11T15:00:00Z');
    expect(dueDay('NORMAL', friday, 'America/Bogota')).toBe('2026-12-16');
    expect(dueDay('PRIME', friday, 'America/Bogota')).toBe('2026-12-14');
  });

  it('an order received on Thursday night (Bogotá) but Friday in UTC counts from Thursday', () => {
    expect(
      dueDay('PRIME', new Date('2026-12-11T03:00:00Z'), 'America/Bogota'),
    ).toBe('2026-12-11');
  });
});
