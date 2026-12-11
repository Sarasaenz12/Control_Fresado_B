import { formatSize, parseSize } from './size.js';

describe('formatSize', () => {
  it('writes diameter × height and color the way the lab says it', () => {
    expect(formatSize(98, 18, 'A2')).toBe('98×18 A2');
    expect(formatSize(98, 14, 'B1')).toBe('98×14 B1');
  });
});

describe('parseSize', () => {
  it.each([
    ['98X18A2', 98, 18, 'A2'],
    ['98x18a2', 98, 18, 'A2'],
    ['98×18 A2', 98, 18, 'A2'],
    ['  98 X 18  A1 ', 98, 18, 'A1'],
    ['95X20B3', 95, 20, 'B3'],
    ['98X16WHITE', 98, 16, 'WHITE'],
  ])('reads %j as %i × %i %s', (text, diameter, height, color) => {
    expect(parseSize(text)).toEqual({ diameter, height, color });
  });

  it('returns null when the text is not a size', () => {
    for (const bad of ['', 'zirconio', '98X18', 'X18A2', '98X18A2 extra']) {
      expect(parseSize(bad)).toBeNull();
    }
  });

  it('round-trips with formatSize', () => {
    const parsed = parseSize('98X18A2')!;
    expect(formatSize(parsed.diameter, parsed.height, parsed.color)).toBe(
      '98×18 A2',
    );
  });
});
