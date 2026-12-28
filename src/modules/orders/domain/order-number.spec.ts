import {
  hasClientLetter,
  letterOf,
  nextOrderNumber,
  normalizeOrderNumber,
} from './order-number.js';

describe('normalizeOrderNumber', () => {
  it.each([
    ['26', '00026'],
    ['00026', '00026'],
    [' 1044 ', '01044'],
    ['99999', '99999'],
    ['N° 26', '00026'],
  ])('pads %j to five digits: %j', (raw, expected) => {
    expect(normalizeOrderNumber(raw)).toBe(expected);
  });

  // Órdenes con letra del tipo de cliente (D doctor, T técnico-cliente), como las numera el Apps Script.
  it.each([
    ['D001', 'D001'],
    ['T001', 'T001'],
    ['d1', 'D001'],
    ['D-001', 'D001'],
    ['D 0001', 'D001'],
    ['N° D1', 'D001'],
    ['nº t 45', 'T045'],
    ['D1000', 'D1000'],
    [' T999 ', 'T999'],
  ])('reads the client letter in %j as %j', (raw, expected) => {
    expect(normalizeOrderNumber(raw)).toBe(expected);
  });

  it.each([
    '',
    '  ',
    '0',
    '00000',
    '123456',
    '12a',
    'JG',
    '-5',
    '1.5',
    'D',
    'D0',
    'D000',
    'X001',
    'DD001',
    'D1234567',
    'D001A',
  ])('rejects %j', (raw) => {
    expect(normalizeOrderNumber(raw)).toBeNull();
  });

  it('keeps a lettered order apart from the old number with the same digits', () => {
    expect(normalizeOrderNumber('D1')).not.toBe(normalizeOrderNumber('1'));
  });
});

describe('hasClientLetter', () => {
  it('tells the numbers the order script assigns from the old ones', () => {
    expect(hasClientLetter('D001')).toBe(true);
    expect(hasClientLetter('T045')).toBe(true);
    expect(hasClientLetter('00026')).toBe(false);
  });
});

describe('nextOrderNumber', () => {
  it('follows the last number of each client type, with at least 3 digits', () => {
    expect(nextOrderNumber(letterOf('DOCTOR'), 0)).toBe('D001');
    expect(nextOrderNumber(letterOf('DENTAL_TECHNICIAN'), 44)).toBe('T045');
    expect(nextOrderNumber('D', 999)).toBe('D1000');
  });
});
