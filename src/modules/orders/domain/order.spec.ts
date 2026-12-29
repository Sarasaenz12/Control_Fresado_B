import { countablePieces, type ProcedureRecord } from './order.js';

const proc = (over: Partial<ProcedureRecord> = {}): ProcedureRecord => ({
  id: 'p',
  workType: 'Corona',
  pieces: 2,
  teeth: null,
  color: null,
  answers: null,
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
