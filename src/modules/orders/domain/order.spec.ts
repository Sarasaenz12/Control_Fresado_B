import {
  countablePieces,
  hasPendingQuote,
  type ProcedureRecord,
} from './order.js';

const proc = (over: Partial<ProcedureRecord> = {}): ProcedureRecord => ({
  id: 'p',
  workType: 'Corona',
  pieces: 2,
  teeth: null,
  color: null,
  authorization: 'AUTHORIZED',
  ...over,
});

describe('countablePieces', () => {
  it('adds the pieces of authorized and pending procedures', () => {
    expect(
      countablePieces([
        proc(),
        proc({ pieces: 3, authorization: 'PENDING_QUOTE' }),
      ]),
    ).toBe(5);
  });
  it('a rejected procedure leaves the count', () => {
    expect(
      countablePieces([proc(), proc({ pieces: 4, authorization: 'REJECTED' })]),
    ).toBe(2);
  });
  it('an order without procedures counts zero', () => {
    expect(countablePieces([])).toBe(0);
  });
});

describe('hasPendingQuote', () => {
  it('is true only while some procedure waits for a quote', () => {
    expect(
      hasPendingQuote([proc(), proc({ authorization: 'PENDING_QUOTE' })]),
    ).toBe(true);
    expect(hasPendingQuote([proc(), proc({ authorization: 'REJECTED' })])).toBe(
      false,
    );
  });
});
