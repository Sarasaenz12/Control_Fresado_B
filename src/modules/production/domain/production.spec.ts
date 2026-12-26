import {
  boardProcedures,
  changedWhileProducing,
  compareCards,
  findCancelProblem,
  findMoveProblem,
  normalizeMoveReason,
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
  const base = {
    authorization: 'AUTHORIZED',
    from: 'RECEIVED',
    to: 'IN_PRODUCTION',
    role: 'TECHNICIAN',
    reason: null,
    orderCancelled: false,
  } as const;

  it('a procedure of a cancelled order does not move, for anyone', () => {
    for (const role of ['ADMIN', 'TECHNICIAN'] as const) {
      expect(
        findMoveProblem({ ...base, role, orderCancelled: true })?.code,
      ).toBe('ORDER_CANCELLED');
    }
  });

  it('reception moves like the lab: delivers only what is ready and does not reopen', () => {
    const reception = { ...base, role: 'RECEPTION' } as const;
    expect(findMoveProblem(reception)).toBeNull();
    expect(findMoveProblem({ ...reception, to: 'DELIVERED' })?.code).toBe(
      'DELIVERY_REQUIRES_READY',
    );
    expect(
      findMoveProblem({
        ...reception,
        from: 'DELIVERED',
        to: 'READY',
        reason: 'Se entregó por error',
      })?.code,
    ).toBe('DELIVERED_REOPEN_ADMIN_ONLY');
  });

  it('lets an authorized procedure move', () => {
    expect(findMoveProblem(base)).toBeNull();
  });
  it('a rejected procedure does not move, for anyone; one waiting for a quote does', () => {
    for (const role of ['ADMIN', 'TECHNICIAN'] as const) {
      expect(
        findMoveProblem({ ...base, authorization: 'REJECTED', role })?.code,
      ).toBe('PROCEDURE_NOT_AUTHORIZED');
      expect(
        findMoveProblem({ ...base, authorization: 'PENDING_QUOTE', role }),
      ).toBeNull();
    }
  });
  it('refuses a move to the state it already has', () => {
    expect(findMoveProblem({ ...base, from: 'READY', to: 'READY' })?.code).toBe(
      'STATE_UNCHANGED',
    );
  });

  describe('Edgar (TECHNICIAN)', () => {
    it.each([
      ['RECEIVED', 'IN_PRODUCTION'],
      ['IN_PRODUCTION', 'READY'],
      ['READY', 'IN_PRODUCTION'],
      ['IN_PRODUCTION', 'RECEIVED'],
      ['READY', 'RECEIVED'],
      ['RECEIVED', 'READY'],
    ] as const)('moves %s → %s without a reason', (from, to) => {
      expect(findMoveProblem({ ...base, from, to })).toBeNull();
    });
    it('delivers only from Ready', () => {
      expect(
        findMoveProblem({ ...base, from: 'READY', to: 'DELIVERED' }),
      ).toBeNull();
      for (const from of ['RECEIVED', 'IN_PRODUCTION'] as const) {
        expect(findMoveProblem({ ...base, from, to: 'DELIVERED' })?.code).toBe(
          'DELIVERY_REQUIRES_READY',
        );
      }
    });
    it('can never reopen a delivered one: forbidden, with or without a reason', () => {
      for (const reason of [null, 'Se devolvió']) {
        expect(
          findMoveProblem({ ...base, from: 'DELIVERED', to: 'READY', reason }),
        ).toMatchObject({
          code: 'DELIVERED_REOPEN_ADMIN_ONLY',
          kind: 'FORBIDDEN',
        });
      }
    });
  });

  describe('Camila (ADMIN)', () => {
    const admin = { ...base, role: 'ADMIN' } as const;
    it('reopens a delivered one only with a reason', () => {
      expect(
        findMoveProblem({ ...admin, from: 'DELIVERED', to: 'READY' }),
      ).toMatchObject({ code: 'REOPEN_REASON_REQUIRED', kind: 'RULE' });
      expect(
        findMoveProblem({
          ...admin,
          from: 'DELIVERED',
          to: 'READY',
          reason: 'Volvió a ajuste',
        }),
      ).toBeNull();
    });
    it('moves anywhere else without a reason, including straight to Delivered', () => {
      expect(
        findMoveProblem({ ...admin, from: 'RECEIVED', to: 'DELIVERED' }),
      ).toBeNull();
      expect(
        findMoveProblem({ ...admin, from: 'READY', to: 'RECEIVED' }),
      ).toBeNull();
    });
  });
});

describe('normalizeMoveReason', () => {
  it('cleans spaces and enforces 3 to 200 characters', () => {
    expect(normalizeMoveReason('  Ajuste   de color ')).toBe('Ajuste de color');
    for (const bad of ['', '  ', 'ab', 'x'.repeat(201)])
      expect(normalizeMoveReason(bad)).toBeNull();
  });
});

describe('boardProcedures', () => {
  const p = (
    state: 'READY' | 'DELIVERED',
    authorization: 'AUTHORIZED' | 'PENDING_QUOTE' | 'REJECTED' = 'AUTHORIZED',
  ) => ({ state, authorization });

  it('hides the rejected ones', () => {
    expect(boardProcedures([p('READY'), p('READY', 'REJECTED')])).toEqual([
      p('READY'),
    ]);
  });

  it('keeps what was delivered while something is missing; with all delivered the order leaves', () => {
    expect(boardProcedures([p('DELIVERED'), p('READY')])).toHaveLength(2);
    expect(
      boardProcedures([p('DELIVERED'), p('READY', 'PENDING_QUOTE')]),
    ).toHaveLength(2);
    expect(
      boardProcedures([p('DELIVERED'), p('DELIVERED'), p('READY', 'REJECTED')]),
    ).toEqual([]);
  });
});

describe('findCancelProblem', () => {
  it('cancels an order whose procedures are not delivered, milled or not', () => {
    expect(findCancelProblem([])).toBeNull();
    expect(
      findCancelProblem(['RECEIVED', 'IN_PRODUCTION', 'READY']),
    ).toBeNull();
  });

  it('does not cancel an order with something delivered: the pending ones are rejected instead', () => {
    expect(findCancelProblem(['READY', 'DELIVERED'])?.code).toBe(
      'ORDER_HAS_DELIVERIES',
    );
  });
});

describe('changedWhileProducing', () => {
  const since = new Date('2026-12-23T10:00:00Z');
  const edit = (at: string) => ({
    at: new Date(at),
    summary: 'color: A1 → A2',
  });

  it('warns only about changes made after the work started', () => {
    const later = edit('2026-12-23T11:00:00Z');
    expect(changedWhileProducing('IN_PRODUCTION', since, later)).toBe(
      'color: A1 → A2',
    );
    expect(
      changedWhileProducing(
        'IN_PRODUCTION',
        since,
        edit('2026-12-23T09:00:00Z'),
      ),
    ).toBeNull();
    expect(changedWhileProducing('READY', since, later)).toBeNull();
    expect(changedWhileProducing('IN_PRODUCTION', since, null)).toBeNull();
  });
});
