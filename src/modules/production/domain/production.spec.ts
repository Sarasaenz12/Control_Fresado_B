import {
  compareCards,
  findMoveProblem,
  isVisibleOnBoard,
  type CardOrder,
} from './production.js';

const card = (over: Partial<CardOrder> = {}): CardOrder => ({
  priority: 'NORMAL',
  receivedAt: new Date('2026-12-10T10:00:00Z'),
  orderNumber: '00026',
  workType: 'Corona',
  ...over,
});

describe('compareCards — priority board order', () => {
  it('Prime goes before Normal, even if it arrived later', () => {
    const prime = card({
      priority: 'PRIME',
      receivedAt: new Date('2026-12-11T10:00:00Z'),
    });
    expect([card(), prime].sort(compareCards)[0]).toBe(prime);
  });
  it('within a priority the oldest order goes first, then by number and work type', () => {
    const old = card({
      receivedAt: new Date('2026-12-09T10:00:00Z'),
      orderNumber: '00030',
    });
    const a = card({ orderNumber: '00026', workType: 'Apoyo' });
    const b = card({ orderNumber: '00026', workType: 'Corona' });
    expect([b, a, old].sort(compareCards)).toEqual([old, a, b]);
  });
});

describe('findMoveProblem', () => {
  it('lets an authorized procedure move to another state', () => {
    expect(
      findMoveProblem({
        authorization: 'AUTHORIZED',
        from: 'RECEIVED',
        to: 'IN_PRODUCTION',
      }),
    ).toBeNull();
  });
  it.each(['PENDING_QUOTE', 'REJECTED'] as const)(
    'a %s procedure does not move',
    (authorization) => {
      expect(
        findMoveProblem({
          authorization,
          from: 'RECEIVED',
          to: 'IN_PRODUCTION',
        })?.code,
      ).toBe('PROCEDURE_NOT_AUTHORIZED');
    },
  );
  it('refuses a move to the state it already has', () => {
    expect(
      findMoveProblem({
        authorization: 'AUTHORIZED',
        from: 'READY',
        to: 'READY',
      })?.code,
    ).toBe('STATE_UNCHANGED');
  });
});

describe('isVisibleOnBoard', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  it('a rejected procedure is not on the board', () => {
    expect(
      isVisibleOnBoard(
        { authorization: 'REJECTED', state: 'RECEIVED', updatedAt: null },
        now,
      ),
    ).toBe(false);
  });
  it('pending quote shows (blocked) so Camila sees what waits', () => {
    expect(
      isVisibleOnBoard(
        { authorization: 'PENDING_QUOTE', state: 'RECEIVED', updatedAt: null },
        now,
      ),
    ).toBe(true);
  });
  it('delivered stays visible for 7 days, then leaves the board', () => {
    const delivered = (iso: string) => ({
      authorization: 'AUTHORIZED' as const,
      state: 'DELIVERED' as const,
      updatedAt: new Date(iso),
    });
    expect(isVisibleOnBoard(delivered('2026-12-05T12:00:01Z'), now)).toBe(true);
    expect(isVisibleOnBoard(delivered('2026-12-04T11:59:59Z'), now)).toBe(
      false,
    );
  });
});
