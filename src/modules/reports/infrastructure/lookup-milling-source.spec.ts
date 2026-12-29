import type { DiscsLookup } from '../../discs/index.js';
import type { OrderRecord, OrdersLookup } from '../../orders/index.js';
import type { VerificationLookup } from '../../verification/index.js';
import { LookupMillingSource } from './lookup-milling-source.js';

const AT = new Date('2026-12-15T15:00:00Z');
const order = (id: string, cancelled: boolean): OrderRecord => ({
  id,
  number: id,
  client: 'Cliente',
  clientId: null,
  technicianId: null,
  area: 'LAB',
  priority: 'NORMAL',
  paymentStatus: null,
  receivedAt: AT,
  missingInfo: null,
  cancellation: cancelled
    ? { at: AT, reason: 'El doctor desistió', byId: 'camila' }
    : null,
  procedures: [
    {
      id: `${id}-p1`,
      workType: 'Corona',
      pieces: 2,
      teeth: null,
      color: null,
      answers: null,
      authorization: 'AUTHORIZED',
    },
  ],
});

// Dobles mínimos de las API públicas: solo lo que la fuente usa.
const source = (orders: OrderRecord[]) =>
  new LookupMillingSource(
    {
      validPieces: () => Promise.resolve(new Map()),
      listValidBetween: () =>
        Promise.resolve(
          orders.map((o) => ({
            verifiedAt: AT,
            orderId: o.id,
            procedureId: `${o.id}-p1`,
            discId: 'disc-1',
            pieces: 2,
          })),
        ),
    } as unknown as VerificationLookup,
    {
      findById: (id: string) =>
        Promise.resolve(orders.find((o) => o.id === id) ?? null),
    } as unknown as OrdersLookup,
    {
      findMaterial: () => Promise.resolve('Zirconio'),
    } as unknown as DiscsLookup,
  );

describe('LookupMillingSource', () => {
  it('counts the valid pieces of open orders', async () => {
    expect(await source([order('D045', false)]).listValid(AT, AT)).toEqual([
      {
        at: AT,
        material: 'Zirconio',
        procedure: 'Corona',
        area: 'LAB',
        pieces: 2,
      },
    ]);
  });

  it('leaves a cancelled order out of the production count (its disc use stays in the disc reports)', async () => {
    const rows = await source([
      order('D045', true),
      order('D046', false),
    ]).listValid(AT, AT);
    expect(rows).toHaveLength(1);
  });
});
