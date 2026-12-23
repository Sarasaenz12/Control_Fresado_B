import { findEditProblem, findRemoveProblem } from './work-rules.js';

describe('findEditProblem', () => {
  it('allows a work not finished yet', () => {
    expect(findEditProblem('RECEIVED')).toBeNull();
    expect(findEditProblem('IN_PRODUCTION')).toBeNull();
  });

  it.each(['READY', 'DELIVERED'] as const)(
    'rejects one that is %s',
    (state) => {
      expect(findEditProblem(state)?.code).toBe('WORK_ALREADY_DONE');
    },
  );
});

describe('findRemoveProblem', () => {
  const ok = { state: 'RECEIVED', withDisc: 0, works: 2 } as const;

  it('allows a work without a disc while the order keeps another one', () => {
    expect(findRemoveProblem(ok)).toBeNull();
  });

  it('rejects a finished work, one with a disc, and the last of the order', () => {
    expect(findRemoveProblem({ ...ok, state: 'READY' })?.code).toBe(
      'WORK_ALREADY_DONE',
    );
    expect(findRemoveProblem({ ...ok, withDisc: 1 })?.code).toBe(
      'WORK_HAS_DISC',
    );
    expect(findRemoveProblem({ ...ok, works: 1 })?.code).toBe(
      'ORDER_NEEDS_A_WORK',
    );
  });
});
