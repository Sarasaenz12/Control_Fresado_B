import {
  findStatusProblem,
  normalizeStatusNote,
  type OrderStatus,
} from './order-status.js';

const open: OrderStatus = { missingInfo: null, cancellation: null };
const cancelled: OrderStatus = {
  missingInfo: null,
  cancellation: {
    at: new Date('2026-12-22T15:00:00Z'),
    reason: 'El doctor desistió',
    byId: 'camila',
  },
};

describe('normalizeStatusNote', () => {
  it('collapses spaces and keeps a note of 3 to 200 characters', () => {
    expect(normalizeStatusNote('  falta   el STL  del 22 ')).toBe(
      'falta el STL del 22',
    );
    expect(normalizeStatusNote('abc')).toBe('abc');
    expect(normalizeStatusNote('x'.repeat(200))).toHaveLength(200);
  });

  it.each(['', '  ', 'ab', 'x'.repeat(201)])('rejects %j', (raw) => {
    expect(normalizeStatusNote(raw)).toBeNull();
  });
});

describe('findStatusProblem', () => {
  it('lets Camila mark, update and clear the missing information of an open order', () => {
    expect(findStatusProblem(open, 'MARK_MISSING_INFO')).toBeNull();
    expect(
      findStatusProblem(
        { ...open, missingInfo: 'falta el color' },
        'MARK_MISSING_INFO',
      ),
    ).toBeNull();
    expect(
      findStatusProblem(
        { ...open, missingInfo: 'falta el color' },
        'CLEAR_MISSING_INFO',
      ),
    ).toBeNull();
  });

  it('does not clear what is not marked', () => {
    expect(findStatusProblem(open, 'CLEAR_MISSING_INFO')?.code).toBe(
      'MISSING_INFO_NOT_SET',
    );
  });

  it('does not mark missing information on a cancelled order', () => {
    expect(findStatusProblem(cancelled, 'MARK_MISSING_INFO')?.code).toBe(
      'ORDER_CANCELLED',
    );
  });

  it('cancels only an open order and reopens only a cancelled one', () => {
    expect(findStatusProblem(open, 'CANCEL')).toBeNull();
    expect(findStatusProblem(cancelled, 'CANCEL')?.code).toBe(
      'ORDER_ALREADY_CANCELLED',
    );
    expect(findStatusProblem(cancelled, 'REOPEN')).toBeNull();
    expect(findStatusProblem(open, 'REOPEN')?.code).toBe('ORDER_NOT_CANCELLED');
  });
});
