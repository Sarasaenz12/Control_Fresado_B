import { ProductionService } from './production.service.js';
import {
  InMemoryOrderDirectory,
  InMemoryProduction,
  InMemoryUserDirectory,
} from './testing/in-memory-production.js';
import type { OrderSnapshot } from './ports.js';

const NOW = new Date('2026-12-11T15:00:00Z');
const order = (
  over: Partial<OrderSnapshot> & Pick<OrderSnapshot, 'id' | 'number'>,
): OrderSnapshot => ({
  client: 'Cliente',
  area: 'LAB',
  priority: 'NORMAL',
  receivedAt: new Date('2026-12-10T10:00:00Z'),
  missingInfo: null,
  cancelled: false,
  technicianId: 'edgar',
  procedures: [
    {
      id: `${over.id}-p1`,
      workType: 'Corona',
      pieces: 1,
      teeth: null,
      color: null,
      authorization: 'AUTHORIZED',
    },
  ],
  ...over,
});

const edgar = { userId: 'edgar', role: 'TECHNICIAN' } as const;
const camila = { userId: 'camila', role: 'ADMIN' } as const;

const setup = (orders: OrderSnapshot[]) => {
  const repo = new InMemoryProduction();
  const directory = new InMemoryOrderDirectory(orders);
  return {
    repo,
    directory,
    service: new ProductionService(
      repo,
      directory,
      new InMemoryUserDirectory({ edgar: 'Edgar', camila: 'Camila' }),
      'America/Bogota',
      () => NOW,
    ),
  };
};

describe('ProductionService.board', () => {
  it('puts every procedure in Received until it moves, grouped by state', async () => {
    const { service } = setup([order({ id: 'a', number: '00026' })]);
    const board = await service.board(camila);
    expect(board.RECEIVED.map((c) => c.orderNumber)).toEqual(['00026']);
    expect(board.IN_PRODUCTION).toEqual([]);
    expect(board.READY).toEqual([]);
    expect(board.DELIVERED).toEqual([]);
  });

  it('each card carries the committed date of its order (business days, lab time zone)', async () => {
    const { service } = setup([
      order({ id: 'a', number: '00026' }),
      order({ id: 'b', number: '00027', priority: 'PRIME' }),
    ]);
    const due = Object.fromEntries(
      (await service.board(camila)).RECEIVED.map((c) => [
        c.orderNumber,
        c.dueDate,
      ]),
    );
    // Recibidas el jueves 10-dic: Normal, tres días hábiles (martes 15); Prime, uno (viernes 11).
    expect(due).toEqual({ '00026': '2026-12-15', '00027': '2026-12-11' });
  });

  it('orders each column by priority: Prime first, then the oldest', async () => {
    const { service } = setup([
      order({
        id: 'n1',
        number: '00030',
        receivedAt: new Date('2026-12-09T10:00:00Z'),
      }),
      order({
        id: 'p1',
        number: '00031',
        priority: 'PRIME',
        receivedAt: new Date('2026-12-11T10:00:00Z'),
      }),
      order({
        id: 'n2',
        number: '00027',
        receivedAt: new Date('2026-12-10T10:00:00Z'),
      }),
    ]);
    expect(
      (await service.board(camila)).RECEIVED.map((c) => c.orderNumber),
    ).toEqual(['00031', '00030', '00027']);
  });

  it('shows a pending-quote procedure as blocked, hides a rejected one, and each procedure is its own card', async () => {
    const { service } = setup([
      order({
        id: 'a',
        number: '00026',
        procedures: [
          {
            id: 'ok',
            workType: 'Corona',
            pieces: 2,
            teeth: null,
            color: null,
            authorization: 'AUTHORIZED',
          },
          {
            id: 'quote',
            workType: 'Apoyo',
            pieces: 1,
            teeth: null,
            color: null,
            authorization: 'PENDING_QUOTE',
          },
          {
            id: 'rej',
            workType: 'Carilla',
            pieces: 1,
            teeth: null,
            color: null,
            authorization: 'REJECTED',
          },
        ],
      }),
    ]);
    const cards = (await service.board(camila)).RECEIVED;
    expect(cards.map((c) => [c.workType, c.blocked])).toEqual([
      ['Apoyo', true],
      ['Corona', false],
    ]);
  });

  it('moves a card to its new column; an order with everything delivered leaves the board', async () => {
    const { service, repo } = setup([
      order({ id: 'a', number: '00026' }),
      order({ id: 'b', number: '00027' }),
    ]);
    await service.move('a', 'a-p1', 'IN_PRODUCTION', edgar);
    expect(
      (await service.board(camila)).IN_PRODUCTION.map((c) => c.orderNumber),
    ).toEqual(['00026']);
    repo.rows.set('b-p1', {
      procedureId: 'b-p1',
      state: 'DELIVERED',
      updatedAt: new Date('2026-12-01T10:00:00Z'),
    });
    const board = await service.board(camila);
    expect(board.DELIVERED).toEqual([]);
    expect(board.RECEIVED).toEqual([]);
  });
});

describe('ProductionService.move', () => {
  it('moves forward and back among states', async () => {
    const { service } = setup([order({ id: 'a', number: '00026' })]);
    expect(await service.move('a', 'a-p1', 'READY', edgar)).toEqual({
      procedureId: 'a-p1',
      state: 'READY',
    });
    expect((await service.move('a', 'a-p1', 'RECEIVED', edgar)).state).toBe(
      'RECEIVED',
    );
  });

  it('a pending-quote or rejected procedure does not advance, while the others do', async () => {
    const { service, repo } = setup([
      order({
        id: 'a',
        number: '00026',
        procedures: [
          {
            id: 'ok',
            workType: 'Corona',
            pieces: 1,
            teeth: null,
            color: null,
            authorization: 'AUTHORIZED',
          },
          {
            id: 'quote',
            workType: 'Apoyo',
            pieces: 1,
            teeth: null,
            color: null,
            authorization: 'PENDING_QUOTE',
          },
          {
            id: 'rej',
            workType: 'Carilla',
            pieces: 1,
            teeth: null,
            color: null,
            authorization: 'REJECTED',
          },
        ],
      }),
    ]);
    await expect(
      service.move('a', 'quote', 'IN_PRODUCTION', edgar),
    ).rejects.toMatchObject({ code: 'PROCEDURE_NOT_AUTHORIZED' });
    await expect(
      service.move('a', 'rej', 'IN_PRODUCTION', edgar),
    ).rejects.toMatchObject({ code: 'PROCEDURE_NOT_AUTHORIZED' });
    await service.move('a', 'ok', 'IN_PRODUCTION', edgar);
    expect([...repo.rows.keys()]).toEqual(['ok']);
  });

  it('refuses the state it already has, and unknown order or procedure', async () => {
    const { service } = setup([order({ id: 'a', number: '00026' })]);
    await expect(
      service.move('a', 'a-p1', 'RECEIVED', edgar),
    ).rejects.toMatchObject({ code: 'STATE_UNCHANGED' });
    await expect(
      service.move('nope', 'a-p1', 'READY', edgar),
    ).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    await expect(
      service.move('a', 'nope', 'READY', edgar),
    ).rejects.toMatchObject({ code: 'PROCEDURE_NOT_FOUND' });
  });
});

describe('ProductionService.move — retrocesos, entrega y reapertura (#36)', () => {
  const one = () => setup([order({ id: 'a', number: '00026' })]);

  it('every change is recorded: who, when, from → to, and the reason', async () => {
    const { service, repo } = one();
    await service.move('a', 'a-p1', 'IN_PRODUCTION', edgar);
    await service.move(
      'a',
      'a-p1',
      'RECEIVED',
      edgar,
      '  Falta   el archivo STL ',
    );
    expect(repo.changes).toEqual([
      expect.objectContaining({
        from: 'RECEIVED',
        to: 'IN_PRODUCTION',
        changedById: 'edgar',
        reason: null,
        at: NOW,
      }),
      expect.objectContaining({
        from: 'IN_PRODUCTION',
        to: 'RECEIVED',
        changedById: 'edgar',
        reason: 'Falta el archivo STL',
      }),
    ]);
  });

  it('a refused move leaves no trace and no change', async () => {
    const { service, repo } = one();
    await expect(
      service.move('a', 'a-p1', 'DELIVERED', edgar),
    ).rejects.toMatchObject({ code: 'DELIVERY_REQUIRES_READY' });
    expect(repo.changes).toHaveLength(0);
    expect(repo.rows.size).toBe(0);
  });

  it('Edgar delivers from Ready, but can never reopen it (403)', async () => {
    const { service } = one();
    await service.move('a', 'a-p1', 'READY', edgar);
    await service.move('a', 'a-p1', 'DELIVERED', edgar);
    await expect(
      service.move('a', 'a-p1', 'READY', edgar, 'Lo devolvieron'),
    ).rejects.toMatchObject({
      code: 'DELIVERED_REOPEN_ADMIN_ONLY',
      status: 403,
    });
  });

  it('Camila reopens a delivered one only with a reason, and it stays in the history', async () => {
    const { service, repo } = one();
    await service.move('a', 'a-p1', 'READY', edgar);
    await service.move('a', 'a-p1', 'DELIVERED', edgar);
    await expect(
      service.move('a', 'a-p1', 'READY', camila),
    ).rejects.toMatchObject({ code: 'REOPEN_REASON_REQUIRED', status: 422 });
    expect(
      (
        await service.move(
          'a',
          'a-p1',
          'READY',
          camila,
          'Vuelve a ajuste de color',
        )
      ).state,
    ).toBe('READY');
    expect(repo.changes.at(-1)).toMatchObject({
      from: 'DELIVERED',
      to: 'READY',
      changedById: 'camila',
      reason: 'Vuelve a ajuste de color',
    });
  });

  it('a reason that is written but invalid is refused, not ignored', async () => {
    const { service } = one();
    await expect(
      service.move('a', 'a-p1', 'IN_PRODUCTION', edgar, 'x'),
    ).rejects.toMatchObject({ code: 'MOVE_REASON_INVALID' });
  });
});

describe('ProductionService.history (#37)', () => {
  // NOW = 2026-12-11 10:00 en Bogotá
  const setupDay = async () => {
    const ctx = setup([
      order({
        id: 'a',
        number: '00026',
        procedures: [
          {
            id: 'a-p1',
            workType: 'Corona',
            pieces: 3,
            teeth: null,
            color: null,
            authorization: 'AUTHORIZED',
          },
        ],
      }),
      order({
        id: 'b',
        number: '00027',
        procedures: [
          {
            id: 'b-p1',
            workType: 'Puente',
            pieces: 2,
            teeth: null,
            color: null,
            authorization: 'AUTHORIZED',
          },
        ],
      }),
    ]);
    await ctx.service.move('a', 'a-p1', 'READY', edgar);
    await ctx.service.move('b', 'b-p1', 'IN_PRODUCTION', camila);
    await ctx.service.move('a', 'a-p1', 'DELIVERED', edgar);
    await ctx.service.move('a', 'a-p1', 'READY', camila, 'Vuelve a ajuste');
    return ctx;
  };

  it("lists the day's changes with order, piece count, who, from → to and reason", async () => {
    const { service } = await setupDay();
    const h = await service.history('2026-12-11');
    expect(
      h.changes.map((c) => [
        c.orderNumber,
        c.from,
        c.to,
        c.changedByName,
        c.reason,
      ]),
    ).toEqual([
      ['00026', 'RECEIVED', 'READY', 'Edgar', null],
      ['00027', 'RECEIVED', 'IN_PRODUCTION', 'Camila', null],
      ['00026', 'READY', 'DELIVERED', 'Edgar', null],
      ['00026', 'DELIVERED', 'READY', 'Camila', 'Vuelve a ajuste'],
    ]);
    expect(h.changes[0]).toMatchObject({
      workType: 'Corona',
      pieces: 3,
      changedAt: NOW.toISOString(),
    });
  });

  it('summarizes how much reached each state that day, counting reopenings', async () => {
    const { service } = await setupDay();
    const h = await service.history('2026-12-11');
    expect(h.byState).toEqual({
      RECEIVED: { changes: 0, pieces: 0 },
      IN_PRODUCTION: { changes: 1, pieces: 2 },
      READY: { changes: 2, pieces: 6 },
      DELIVERED: { changes: 1, pieces: 3 },
    });
    expect(h.reopened).toBe(1);
  });

  it('filters by user', async () => {
    const { service } = await setupDay();
    const h = await service.history('2026-12-11', 'edgar');
    expect(h.userId).toBe('edgar');
    expect(h.changes.map((c) => c.changedByName)).toEqual(['Edgar', 'Edgar']);
  });

  it('another day is empty, and a bad date is refused', async () => {
    const { service } = await setupDay();
    expect((await service.history('2026-12-10')).changes).toEqual([]);
    await expect(service.history('2026-02-30')).rejects.toMatchObject({
      code: 'HISTORY_DATE_INVALID',
    });
  });
});

describe('ProductionService — order status (missing information and cancellation)', () => {
  it('a card shows what its order is missing, and still moves', async () => {
    const { service } = setup([
      order({ id: 'a', number: 'D045', missingInfo: 'falta el STL del 22' }),
      order({ id: 'b', number: 'D046' }),
    ]);
    const cards = (await service.board(camila)).RECEIVED;
    expect(cards.map((c) => [c.orderNumber, c.missingInfo])).toEqual([
      ['D045', 'falta el STL del 22'],
      ['D046', null],
    ]);
    await service.move('a', 'a-p1', 'IN_PRODUCTION', edgar);
    expect((await service.board(camila)).IN_PRODUCTION[0].orderNumber).toBe(
      'D045',
    );
  });

  it('a cancelled order leaves the board and its cards do not move', async () => {
    const { service } = setup([
      order({ id: 'a', number: 'D045', cancelled: true }),
      order({ id: 'b', number: 'D046' }),
    ]);
    expect(
      (await service.board(camila)).RECEIVED.map((c) => c.orderNumber),
    ).toEqual(['D046']);
    await expect(
      service.move('a', 'a-p1', 'IN_PRODUCTION', camila),
    ).rejects.toMatchObject({ code: 'ORDER_CANCELLED' });
  });

  it('Camila cancels an order with nothing delivered, even with pieces already milled', async () => {
    const { service, directory } = setup([
      order({
        id: 'a',
        number: 'D045',
        procedures: [
          {
            id: 'crown',
            workType: 'Corona',
            pieces: 1,
            teeth: null,
            color: null,
            authorization: 'AUTHORIZED',
          },
          {
            id: 'bridge',
            workType: 'Puente',
            pieces: 3,
            teeth: null,
            color: null,
            authorization: 'AUTHORIZED',
          },
        ],
      }),
    ]);
    await service.move('a', 'crown', 'IN_PRODUCTION', edgar);
    await service.move('a', 'crown', 'READY', edgar);
    await service.cancelOrder('a', 'El doctor desistió', camila);
    expect(directory.cancelled).toEqual([
      { orderId: 'a', reason: 'El doctor desistió', changedById: 'camila' },
    ]);
  });

  it('does not cancel an order with something delivered, nor an unknown order', async () => {
    const { service, directory } = setup([
      order({
        id: 'a',
        number: 'D045',
        procedures: [
          {
            id: 'crown',
            workType: 'Corona',
            pieces: 1,
            teeth: null,
            color: null,
            authorization: 'AUTHORIZED',
          },
          {
            id: 'bridge',
            workType: 'Puente',
            pieces: 3,
            teeth: null,
            color: null,
            authorization: 'AUTHORIZED',
          },
        ],
      }),
    ]);
    for (const to of ['IN_PRODUCTION', 'READY', 'DELIVERED'] as const) {
      await service.move('a', 'crown', to, edgar);
    }
    await expect(
      service.cancelOrder('a', 'El doctor desistió', camila),
    ).rejects.toMatchObject({ code: 'ORDER_HAS_DELIVERIES' });
    await expect(
      service.cancelOrder('nope', 'El doctor desistió', camila),
    ).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    expect(directory.cancelled).toEqual([]);
  });
});
