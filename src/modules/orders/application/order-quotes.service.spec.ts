import { NO_CHARGE } from '../domain/order-price.js';
import type { OrderRecord } from '../domain/order.js';
import { OrderQuotesService } from './order-quotes.service.js';
import { InMemoryOrders } from './testing/in-memory-orders.js';

const setup = (over: Partial<OrderRecord> = {}) => {
  const order: OrderRecord = {
    id: 'o1',
    number: '00026',
    client: 'Clínica Demo',
    clientId: null,
    technicianId: null,
    area: 'LAB',
    priority: 'PRIME',
    paymentStatus: null,
    receivedAt: new Date('2026-12-10T10:00:00Z'),
    missingInfo: null,
    cancellation: null,
    procedures: [
      {
        id: 'p1',
        workType: 'Barra',
        pieces: 2,
        teeth: null,
        color: null,
        answers: null,
        authorization: 'PENDING_QUOTE',
        charge: { ...NO_CHARGE, toQuote: true },
      },
    ],
    ...over,
  };
  return new OrderQuotesService(new InMemoryOrders([order]));
};
const target = {
  orderId: 'o1',
  procedureId: 'p1',
  started: false,
  changedById: 'leidy',
};

describe('OrderQuotesService', () => {
  it('the value is not charged until the client accepts it, and then it takes Prime', async () => {
    const quotes = setup();
    const waiting = await quotes.setValue(target, { unitPrice: 100_000 });
    expect(waiting).toMatchObject({
      pendingQuote: true,
      procedures: [{ quote: 'AWAITING_ANSWER', price: { unitPrice: 100_000 } }],
      pricing: { total: 0, toQuote: 1 },
    });
    expect(await quotes.answer(target, { answer: 'ACCEPTED' })).toMatchObject({
      pendingQuote: false,
      procedures: [{ quote: 'ACCEPTED', authorization: 'AUTHORIZED' }],
      pricing: { subtotal: 200_000, total: 260_000, toQuote: 0 },
    });
  });

  it('a written reason has to say something', async () => {
    await expect(
      setup().setValue(target, { unitPrice: 1, reason: ' a ' }),
    ).rejects.toMatchObject({ code: 'QUOTE_REASON_INVALID' });
  });

  it('refuses a cancelled order, an unknown work and an answer without value', async () => {
    const cancellation = { at: new Date(), reason: 'Prueba', byId: 'camila' };
    await expect(
      setup({ cancellation }).setValue(target, { unitPrice: 1 }),
    ).rejects.toMatchObject({ code: 'ORDER_CANCELLED' });
    await expect(
      setup().setValue({ ...target, procedureId: 'x' }, { unitPrice: 1 }),
    ).rejects.toMatchObject({ code: 'PROCEDURE_NOT_FOUND' });
    await expect(
      setup().answer(target, { answer: 'ACCEPTED' }),
    ).rejects.toMatchObject({ code: 'QUOTE_VALUE_MISSING' });
  });
});
