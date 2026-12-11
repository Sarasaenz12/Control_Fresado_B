import { normalizeReprocessReason } from './reprocess.js';

describe('normalizeReprocessReason', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeReprocessReason('  Fresa   rota \n en la  pieza ')).toBe(
      'Fresa rota en la pieza',
    );
  });
  it.each(['', '   ', 'ab', 'x'.repeat(201)])(
    'refuses %j (mandatory, 3 to 200 characters)',
    (raw) => {
      expect(normalizeReprocessReason(raw)).toBeNull();
    },
  );
  it('accepts the limits', () => {
    expect(normalizeReprocessReason('abc')).toBe('abc');
    expect(normalizeReprocessReason('x'.repeat(200))).toHaveLength(200);
  });
});
