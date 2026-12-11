import { NotFound } from '../../../common/errors/domain-error.js';
import type { OrderRecord } from '../domain/order.js';
import { OrdersService } from './orders.service.js';
import { InMemoryOrders } from './testing/in-memory-orders.js';

const order = (
  number: string,
  over: Partial<OrderRecord> = {},
): OrderRecord => ({
  id: `id-${number}`,
  number,
  client: 'Clínica Demo',
  area: 'LAB',
  priority: 'NORMAL',
  paymentStatus: null,
  receivedAt: new Date('2026-12-10T10:00:00Z'),
  procedures: [
    {
      id: `p-${number}`,
      workType: 'Corona',
      pieces: 2,
      authorization: 'AUTHORIZED',
    },
  ],
  ...over,
});

const page = { limit: 50, offset: 0 };

describe('OrdersService', () => {
  const service = (...rows: OrderRecord[]) =>
    new OrdersService(new InMemoryOrders(rows));

  it('shows an order with its procedures, its countable pieces and whether a quote is pending', async () => {
    const view = await service(
      order('00026', {
        paymentStatus: 'PARTIAL',
        procedures: [
          {
            id: 'a',
            workType: 'Corona',
            pieces: 2,
            authorization: 'AUTHORIZED',
          },
          {
            id: 'b',
            workType: 'Puente',
            pieces: 3,
            authorization: 'PENDING_QUOTE',
          },
          {
            id: 'c',
            workType: 'Carilla',
            pieces: 4,
            authorization: 'REJECTED',
          },
        ],
      }),
    ).get('id-00026');
    expect(view).toEqual({
      id: 'id-00026',
      number: '00026',
      client: 'Clínica Demo',
      area: 'LAB',
      priority: 'NORMAL',
      paymentStatus: 'PARTIAL',
      receivedAt: '2026-12-10T10:00:00.000Z',
      procedures: [
        { id: 'a', workType: 'Corona', pieces: 2, authorization: 'AUTHORIZED' },
        {
          id: 'b',
          workType: 'Puente',
          pieces: 3,
          authorization: 'PENDING_QUOTE',
        },
        { id: 'c', workType: 'Carilla', pieces: 4, authorization: 'REJECTED' },
      ],
      countablePieces: 5, // el rechazado sale del conteo
      pendingQuote: true,
    });
  });

  it('reports an unknown order as not found', async () => {
    await expect(service().get('nope')).rejects.toBeInstanceOf(NotFound);
  });

  it('filters by area, priority, authorization, number and client', async () => {
    const s = service(
      order('00001', { area: 'CLINIC', client: 'Dental Sur' }),
      order('00002', { priority: 'PRIME' }),
      order('00003', {
        procedures: [
          {
            id: 'x',
            workType: 'Puente',
            pieces: 1,
            authorization: 'PENDING_QUOTE',
          },
        ],
      }),
    );
    const numbers = async (filter: object) =>
      (await s.list({ ...page, ...filter })).items.map((o) => o.number).sort();
    expect(await numbers({ area: 'CLINIC' })).toEqual(['00001']);
    expect(await numbers({ priority: 'PRIME' })).toEqual(['00002']);
    expect(await numbers({ authorization: 'PENDING_QUOTE' })).toEqual([
      '00003',
    ]);
    expect(await numbers({ number: '0002' })).toEqual(['00002']);
    expect(await numbers({ client: 'dental' })).toEqual(['00001']);
    expect(await numbers({})).toEqual(['00001', '00002', '00003']);
  });

  it('lists the newest first and paginates with the total', async () => {
    const s = service(
      order('00001', { receivedAt: new Date('2026-12-01T00:00:00Z') }),
      order('00002', { receivedAt: new Date('2026-12-03T00:00:00Z') }),
      order('00003', { receivedAt: new Date('2026-12-02T00:00:00Z') }),
    );
    const first = await s.list({ limit: 2, offset: 0 });
    expect(first.items.map((o) => o.number)).toEqual(['00002', '00003']);
    expect(first.total).toBe(3);
    expect(
      (await s.list({ limit: 2, offset: 2 })).items.map((o) => o.number),
    ).toEqual(['00001']);
  });
});
