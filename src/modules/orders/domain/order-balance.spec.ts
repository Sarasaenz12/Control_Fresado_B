import { balanceOf } from './order-balance.js';
import type { OrderRecord, ProcedureRecord } from './order.js';

const work = (over: Partial<ProcedureRecord> = {}): ProcedureRecord => ({
  id: 'p1',
  workType: 'Corona',
  pieces: 1,
  teeth: null,
  color: null,
  answers: null,
  authorization: 'AUTHORIZED',
  charge: { unitPrice: 300_000, toQuote: false, units: null, quoted: false },
  ...over,
});
const order = (over: Partial<OrderRecord> = {}): OrderRecord => ({
  id: 'o1',
  number: '00015',
  client: 'Cliente',
  clientId: null,
  technicianId: null,
  area: 'LAB',
  priority: 'NORMAL',
  paymentStatus: null,
  receivedAt: new Date('2026-12-26T14:00:00Z'),
  missingInfo: null,
  cancellation: null,
  procedures: [work()],
  ...over,
});
const toQuote = work({
  id: 'p2',
  charge: { unitPrice: null, toQuote: true, units: null, quoted: false },
});

describe('balanceOf', () => {
  it('goes from pending to partial to paid as payments arrive', () => {
    expect(balanceOf(order())).toEqual({
      paid: 0,
      due: 300_000,
      toHalf: 150_000,
      toReturn: 0,
      totalIsFinal: true,
      status: 'PENDING',
      reported: false,
    });
    expect(balanceOf(order({ paid: 50_000 }))).toMatchObject({
      due: 250_000,
      toHalf: 100_000,
      status: 'PARTIAL',
    });
    expect(balanceOf(order({ paid: 150_000 }))).toMatchObject({
      toHalf: 0,
      status: 'PARTIAL',
    });
    expect(balanceOf(order({ paid: 300_000 }))).toMatchObject({
      due: 0,
      status: 'PAID',
    });
  });

  it('is not paid while a work has no price yet', () => {
    expect(
      balanceOf(order({ paid: 300_000, procedures: [work(), toQuote] })),
    ).toMatchObject({ due: 0, toReturn: 0, status: 'PARTIAL' });
  });

  it('believes the order form until the first payment in Vantia', () => {
    expect(balanceOf(order({ paymentStatus: 'PAID' }))).toMatchObject({
      status: 'PAID',
      reported: true,
      toHalf: 0,
    });
    expect(
      balanceOf(order({ paymentStatus: 'PAID', paid: 100_000 })),
    ).toMatchObject({ status: 'PARTIAL', reported: false, toHalf: 50_000 });
  });

  it('owes the client what was paid in excess after the total went down', () => {
    expect(
      balanceOf(
        order({
          paid: 300_000,
          discount: { amount: 40_000, reason: 'Cliente antiguo' },
        }),
      ),
    ).toMatchObject({ due: 0, toReturn: 40_000, status: 'PAID' });
  });

  it('owes the client everything when the order is cancelled', () => {
    const cancellation = { at: new Date(), reason: 'No va', byId: 'u1' };
    expect(balanceOf(order({ paid: 80_000, cancellation }))).toMatchObject({
      due: 0,
      toHalf: 0,
      toReturn: 80_000,
    });
  });
});
