import { stageOf, type TrackedProcedure } from './stage.js';

const work = (over: Partial<TrackedProcedure> = {}): TrackedProcedure => ({
  authorization: 'AUTHORIZED',
  pieces: 2,
  delivered: false,
  withDisc: 0,
  ...over,
});
const stage = (procedures: TrackedProcedure[], cancelled = false) =>
  stageOf({ cancelled, procedures });

describe('stageOf', () => {
  it('is pending while any work is not delivered', () => {
    expect(stage([work()])).toBe('PENDING');
    expect(stage([work({ delivered: true, withDisc: 2 }), work()])).toBe(
      'PENDING',
    );
  });

  it('goes to review when everything is delivered, until every piece has its disc', () => {
    const done = work({ delivered: true });
    expect(stage([done])).toBe('REVIEW');
    expect(stage([{ ...done, withDisc: 1 }])).toBe('REVIEW');
    expect(stage([{ ...done, withDisc: 2 }, done])).toBe('REVIEW');
    expect(stage([{ ...done, withDisc: 2 }])).toBe('CLOSED');
    expect(stage([{ ...done, withDisc: 3 }])).toBe('CLOSED');
  });

  it('ignores rejected works, and one waiting for a quote keeps the order pending', () => {
    const closed = work({ delivered: true, withDisc: 2 });
    expect(stage([closed, work({ authorization: 'REJECTED' })])).toBe('CLOSED');
    expect(stage([closed, work({ authorization: 'PENDING_QUOTE' })])).toBe(
      'PENDING',
    );
  });

  it('a cancelled order, or one with everything rejected, is only in the history', () => {
    expect(stage([work()], true)).toBe('CLOSED');
    expect(stage([work({ authorization: 'REJECTED' })])).toBe('CLOSED');
  });
});
