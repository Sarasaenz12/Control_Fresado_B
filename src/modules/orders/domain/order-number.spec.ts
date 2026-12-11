import { normalizeOrderNumber } from './order-number.js';

describe('normalizeOrderNumber', () => {
  it.each([
    ['26', '00026'],
    ['00026', '00026'],
    [' 1044 ', '01044'],
    ['99999', '99999'],
  ])('pads %j to five digits: %j', (raw, expected) => {
    expect(normalizeOrderNumber(raw)).toBe(expected);
  });

  it.each(['', '  ', '0', '00000', '123456', '12a', 'JG', '-5', '1.5'])(
    'rejects %j',
    (raw) => {
      expect(normalizeOrderNumber(raw)).toBeNull();
    },
  );
});
