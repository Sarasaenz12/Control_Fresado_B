import { normalizeReason } from './number-correction.js';

describe('normalizeReason', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeReason('  Número   mal   escrito ')).toBe(
      'Número mal escrito',
    );
  });
  it.each(['', '   ', 'ab', null])(
    'rejects a missing or too short reason (%j)',
    (raw) => {
      expect(normalizeReason(raw)).toBeNull();
    },
  );
});
