import { normalizeHistoricalCode } from './historical-code.js';

describe('normalizeHistoricalCode', () => {
  it.each([
    ['  #191jg ', '#191JG'],
    ['122   pmma', '122 PMMA'],
    ['#053', '#053'],
    ['175-a1', '175-A1'],
  ])(
    'writes %j as %j so the same label is always the same text',
    (raw, expected) => {
      expect(normalizeHistoricalCode(raw)).toBe(expected);
    },
  );

  it('treats blank text as no code', () => {
    expect(normalizeHistoricalCode('   ')).toBeNull();
    expect(normalizeHistoricalCode('')).toBeNull();
    expect(normalizeHistoricalCode(null)).toBeNull();
  });
});
