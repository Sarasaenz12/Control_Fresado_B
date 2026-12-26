import {
  assessOrder,
  discrepancyChange,
  type LineAssessment,
} from './discrepancies.js';
import type { Authorization } from './verification.js';

const proc = (
  id: string,
  pieces: number,
  authorization: Authorization = 'AUTHORIZED',
) => ({
  id,
  workType: id,
  pieces,
  authorization,
});
const done = (procedureId: string, pieces: number) => ({ procedureId, pieces });

describe('assessOrder — line status', () => {
  it('a line with no verification is pending, never a discrepancy', () => {
    const r = assessOrder([proc('crown', 3)], []);
    expect(r.lines[0]).toMatchObject({
      status: 'PENDING',
      valid: 0,
      discrepancy: null,
    });
  });

  it('matches when the valid pieces equal the requested ones, adding several discs', () => {
    const r = assessOrder(
      [proc('crown', 3)],
      [done('crown', 1), done('crown', 2)],
    );
    expect(r.lines[0]).toMatchObject({
      status: 'VERIFIED',
      valid: 3,
      difference: 0,
      discrepancy: null,
    });
  });

  it('fewer pieces than requested is a shortage, more is an excess', () => {
    expect(assessOrder([proc('a', 3)], [done('a', 2)]).lines[0]).toMatchObject({
      status: 'DISCREPANCY',
      discrepancy: 'SHORTAGE',
      difference: -1,
    });
    expect(assessOrder([proc('a', 3)], [done('a', 4)]).lines[0]).toMatchObject({
      status: 'DISCREPANCY',
      discrepancy: 'EXCESS',
      difference: 1,
    });
  });

  it('a rejected procedure never generates a discrepancy, even if it has verifications', () => {
    const r = assessOrder([proc('x', 2, 'REJECTED')], [done('x', 5)]);
    expect(r.lines[0]).toMatchObject({ status: 'REJECTED', discrepancy: null });
  });

  it('waiting for a quote does not change the milling: it is compared like the others', () => {
    const q = proc('q', 2, 'PENDING_QUOTE');
    expect(assessOrder([q], []).lines[0].status).toBe('PENDING');
    expect(assessOrder([q], [done('q', 1)]).lines[0].discrepancy).toBe(
      'SHORTAGE',
    );
    expect(assessOrder([q], [done('q', 2)]).status).toBe('COMPLETE');
  });

  it('ignores verifications of procedures that are not in the order', () => {
    expect(assessOrder([proc('a', 1)], [done('other', 9)]).lines[0].valid).toBe(
      0,
    );
  });
});

describe('assessOrder — order status (RF-013)', () => {
  it('pending when nothing is verified', () => {
    expect(assessOrder([proc('a', 1), proc('b', 1)], []).status).toBe(
      'PENDING',
    );
  });
  it('partial when some lines are verified and the rest are pending', () => {
    expect(
      assessOrder([proc('a', 1), proc('b', 1)], [done('a', 1)]).status,
    ).toBe('PARTIAL');
  });
  it('complete when every authorized line is verified', () => {
    expect(
      assessOrder([proc('a', 1), proc('b', 2)], [done('a', 1), done('b', 2)])
        .status,
    ).toBe('COMPLETE');
  });
  it('a rejected procedure does not hold the order back: it can close without it', () => {
    expect(
      assessOrder([proc('a', 1), proc('x', 4, 'REJECTED')], [done('a', 1)])
        .status,
    ).toBe('COMPLETE');
  });
  it('a work waiting for a quote still has to be milled', () => {
    expect(
      assessOrder([proc('a', 1), proc('q', 1, 'PENDING_QUOTE')], [done('a', 1)])
        .status,
    ).toBe('PARTIAL');
  });
  it('any discrepancy makes the order «with discrepancies»', () => {
    expect(
      assessOrder([proc('a', 2), proc('b', 1)], [done('a', 1), done('b', 1)])
        .status,
    ).toBe('DISCREPANCIES');
  });
  it('not required when everything is rejected', () => {
    expect(assessOrder([proc('x', 1, 'REJECTED')], []).status).toBe(
      'NOT_REQUIRED',
    );
  });
});

describe('assessOrder — progress', () => {
  it('rejected pieces do not count toward the requested total or the percentage', () => {
    const r = assessOrder(
      [
        proc('a', 2),
        proc('b', 1),
        proc('x', 5, 'REJECTED'),
        proc('q', 3, 'PENDING_QUOTE'),
      ],
      [done('a', 2)],
    );
    expect(r.progress).toEqual({
      physical: 2,
      requested: 6,
      valid: 2,
      verifiedLines: 1,
      totalLines: 3,
      percent: 33,
    });
  });
  it('100 % when there is nothing to mill', () => {
    expect(assessOrder([proc('x', 1, 'REJECTED')], []).progress.percent).toBe(
      100,
    );
  });
});

describe('assessOrder — reprocesses never count twice', () => {
  const reprocess = (procedureId: string, pieces: number) => ({
    procedureId,
    pieces,
  });

  it('a reprocess adds to the physical pieces but not to the valid ones, and does not create a discrepancy', () => {
    const r = assessOrder([proc('a', 3)], [done('a', 3)], [reprocess('a', 1)]);
    expect(r.lines[0]).toMatchObject({
      valid: 3,
      reprocessed: 1,
      status: 'VERIFIED',
      discrepancy: null,
    });
    expect(r.progress).toMatchObject({ valid: 3, physical: 4 });
    expect(r.status).toBe('COMPLETE');
  });

  it('without reprocesses the physical pieces equal the valid ones', () => {
    const r = assessOrder([proc('a', 3)], [done('a', 2)]);
    expect(r.lines[0].reprocessed).toBe(0);
    expect(r.progress.physical).toBe(2);
  });
});

describe('discrepancyChange — what goes to the history', () => {
  const line = (
    valid: number,
    discrepancy: LineAssessment['discrepancy'],
    status: LineAssessment['status'] = discrepancy ? 'DISCREPANCY' : 'VERIFIED',
  ): LineAssessment => ({
    procedureId: 'crown',
    workType: 'Corona',
    requested: 3,
    valid,
    reprocessed: 0,
    difference: valid - 3,
    status,
    discrepancy,
  });

  it('a discrepancy that goes away is resolved, with before and after', () => {
    expect(discrepancyChange(line(2, 'SHORTAGE'), line(3, null))).toEqual({
      action: 'DISCREPANCY_RESOLVED',
      procedureId: 'crown',
      before: {
        discrepancy: 'SHORTAGE',
        requested: 3,
        valid: 2,
        difference: -1,
      },
      after: { discrepancy: null, requested: 3, valid: 3, difference: 0 },
    });
    // Revertir todo lo de un excedente lo deja pendiente: también se resolvió.
    expect(
      discrepancyChange(line(4, 'EXCESS'), line(0, null, 'PENDING'))?.action,
    ).toBe('DISCREPANCY_RESOLVED');
  });

  it('a new discrepancy, or one that flips from missing to extra, is detected', () => {
    expect(
      discrepancyChange(line(0, null, 'PENDING'), line(2, 'SHORTAGE'))?.action,
    ).toBe('DISCREPANCY_DETECTED');
    expect(
      discrepancyChange(line(2, 'SHORTAGE'), line(4, 'EXCESS')),
    ).toMatchObject({
      action: 'DISCREPANCY_DETECTED',
      before: { discrepancy: 'SHORTAGE' },
      after: { discrepancy: 'EXCESS', difference: 1 },
    });
  });

  it('nothing to record when the kind does not change (still missing, or still fine)', () => {
    expect(
      discrepancyChange(line(1, 'SHORTAGE'), line(2, 'SHORTAGE')),
    ).toBeNull();
    expect(
      discrepancyChange(line(0, null, 'PENDING'), line(3, null)),
    ).toBeNull();
  });
});
