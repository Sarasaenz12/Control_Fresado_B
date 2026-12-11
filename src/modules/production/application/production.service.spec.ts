import { ProductionService } from './production.service.js';
import {
  InMemoryOrderDirectory,
  InMemoryProduction,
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
  procedures: [
    {
      id: `${over.id}-p1`,
      workType: 'Corona',
      pieces: 1,
      authorization: 'AUTHORIZED',
    },
  ],
  ...over,
});

const setup = (orders: OrderSnapshot[]) => {
  const repo = new InMemoryProduction();
  return {
    repo,
    service: new ProductionService(
      repo,
      new InMemoryOrderDirectory(orders),
      () => NOW,
    ),
  };
};

describe('ProductionService.board', () => {
  it('puts every procedure in Received until it moves, grouped by state', async () => {
    const { service } = setup([order({ id: 'a', number: '00026' })]);
    const board = await service.board();
    expect(board.RECEIVED.map((c) => c.orderNumber)).toEqual(['00026']);
    expect(board.IN_PRODUCTION).toEqual([]);
    expect(board.READY).toEqual([]);
    expect(board.DELIVERED).toEqual([]);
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
    expect((await service.board()).RECEIVED.map((c) => c.orderNumber)).toEqual([
      '00031',
      '00030',
      '00027',
    ]);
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
            authorization: 'AUTHORIZED',
          },
          {
            id: 'quote',
            workType: 'Apoyo',
            pieces: 1,
            authorization: 'PENDING_QUOTE',
          },
          {
            id: 'rej',
            workType: 'Carilla',
            pieces: 1,
            authorization: 'REJECTED',
          },
        ],
      }),
    ]);
    const cards = (await service.board()).RECEIVED;
    expect(cards.map((c) => [c.workType, c.blocked])).toEqual([
      ['Apoyo', true],
      ['Corona', false],
    ]);
  });

  it('moves a card to its new column; delivered ones leave the board after 7 days', async () => {
    const { service, repo } = setup([
      order({ id: 'a', number: '00026' }),
      order({ id: 'b', number: '00027' }),
    ]);
    await service.move('a', 'a-p1', 'IN_PRODUCTION', 'edgar');
    expect(
      (await service.board()).IN_PRODUCTION.map((c) => c.orderNumber),
    ).toEqual(['00026']);
    repo.rows.set('b-p1', {
      procedureId: 'b-p1',
      state: 'DELIVERED',
      updatedAt: new Date('2026-12-01T10:00:00Z'),
    });
    expect((await service.board()).DELIVERED).toEqual([]);
  });
});

describe('ProductionService.move', () => {
  it('moves forward and back among states', async () => {
    const { service } = setup([order({ id: 'a', number: '00026' })]);
    expect(await service.move('a', 'a-p1', 'READY', 'edgar')).toEqual({
      procedureId: 'a-p1',
      state: 'READY',
    });
    expect((await service.move('a', 'a-p1', 'RECEIVED', 'edgar')).state).toBe(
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
            authorization: 'AUTHORIZED',
          },
          {
            id: 'quote',
            workType: 'Apoyo',
            pieces: 1,
            authorization: 'PENDING_QUOTE',
          },
          {
            id: 'rej',
            workType: 'Carilla',
            pieces: 1,
            authorization: 'REJECTED',
          },
        ],
      }),
    ]);
    await expect(
      service.move('a', 'quote', 'IN_PRODUCTION', 'e'),
    ).rejects.toMatchObject({ code: 'PROCEDURE_NOT_AUTHORIZED' });
    await expect(
      service.move('a', 'rej', 'IN_PRODUCTION', 'e'),
    ).rejects.toMatchObject({ code: 'PROCEDURE_NOT_AUTHORIZED' });
    await service.move('a', 'ok', 'IN_PRODUCTION', 'e');
    expect([...repo.rows.keys()]).toEqual(['ok']);
  });

  it('refuses the state it already has, and unknown order or procedure', async () => {
    const { service } = setup([order({ id: 'a', number: '00026' })]);
    await expect(
      service.move('a', 'a-p1', 'RECEIVED', 'e'),
    ).rejects.toMatchObject({ code: 'STATE_UNCHANGED' });
    await expect(
      service.move('nope', 'a-p1', 'READY', 'e'),
    ).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    await expect(service.move('a', 'nope', 'READY', 'e')).rejects.toMatchObject(
      { code: 'PROCEDURE_NOT_FOUND' },
    );
  });
});
