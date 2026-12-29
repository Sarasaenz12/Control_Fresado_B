import type { InvoiceView } from '../../billing/index.js';
import type { OrderView } from '../../orders/index.js';
import type { PaymentView } from '../../payments/index.js';
import type { WorkProgress } from '../../production/index.js';
import { MyOrdersService } from './my-orders.service.js';

type Work = OrderView['procedures'][number];
const work = (id: string, over: Partial<Work> = {}) =>
  ({
    id,
    workType: 'Corona Demo',
    pieces: 2,
    teeth: '11,21',
    color: 'VITA A2',
    details: null,
    authorization: 'AUTHORIZED',
    price: { status: 'PRICED', units: 2, unitPrice: 100_000, amount: 200_000 },
    quote: null,
    ...over,
  }) as Work;

const order = (over: Partial<OrderView> = {}) =>
  ({
    id: 'o1',
    number: 'D001',
    client: 'Dra. Prueba',
    clientId: 'c1',
    technicianId: 'edgar',
    priority: 'NORMAL',
    receivedAt: '2026-12-28T15:00:00.000Z',
    dueDate: '2026-12-31',
    procedures: [work('w1')],
    pricing: {
      subtotal: 200_000,
      prime: 0,
      discount: { amount: 10_000, reason: 'Interno' },
      total: 190_000,
      toQuote: 0,
      unpriced: 0,
    },
    paymentStatus: 'PARTIAL',
    balance: {
      paid: 90_000,
      due: 100_000,
      toHalf: 5000,
      toReturn: 0,
      totalIsFinal: true,
      reported: false,
    },
    missingInfo: null,
    cancellation: null,
    ...over,
  }) as OrderView;

const payment = (id: string, over: Partial<PaymentView> = {}): PaymentView => ({
  id,
  amount: 90_000,
  paidOn: '2026-12-28',
  method: 'TRANSFER',
  reference: 'Interna',
  createdBy: 'Leidy',
  createdAt: '2026-12-28T16:00:00.000Z',
  voided: null,
  receipt: null,
  ...over,
});

const invoice = (version: number): InvoiceView => ({
  id: `f${version}`,
  version,
  total: 190_000,
  mayChange: false,
  issuedBy: 'Leidy',
  issuedAt: '2026-12-28T16:00:00.000Z',
});

const setup = (
  orders: OrderView[] = [order()],
  states: Record<string, WorkProgress['state']> = {},
  invoices: InvoiceView[] = [],
) => {
  const list = vi.fn(
    ({ clientId, ids }: { clientId?: string; ids?: string[] }) => {
      const items = orders.filter(
        (o) => o.clientId === clientId && (!ids || ids.includes(o.id)),
      );
      return Promise.resolve({ items, total: items.length });
    },
  );
  const invoiceFile = vi.fn(() =>
    Promise.resolve({ name: 'Factura-D001.pdf', bytes: Buffer.from('pdf') }),
  );
  const patient = { name: 'Paciente Demo', identification: null };
  const service = new MyOrdersService(
    {
      buyer: () =>
        Promise.resolve({
          clientId: 'c1',
          email: 'doctora@prueba.test',
          name: 'Dra. Prueba',
          type: 'DOCTOR',
        }),
    },
    { list },
    {
      find: () =>
        Promise.resolve({
          observations: 'Ajustar',
          paymentMethod: 'TRANSFER',
          patient,
          consent: { by: 'Leidy', at: new Date(0) },
        }),
      listFiles: () =>
        Promise.resolve([
          {
            id: 'a1',
            position: 1,
            stored: { key: 'interna', name: 'boca.stl', size: 1 },
            url: null,
            uploadedBy: 'Leidy',
            uploadedAt: new Date(0),
          },
          {
            id: 'a2',
            position: 2,
            stored: null,
            url: 'https://drive.test/x',
            uploadedBy: null,
            uploadedAt: new Date(0),
          },
        ]),
      patientNames: (ids) =>
        Promise.resolve(new Map(ids.map((id) => [id, patient.name]))),
    },
    {
      progress: () =>
        Promise.resolve(
          new Map(
            Object.entries(states).map(([id, state]) => [
              id,
              { state, since: new Date(0) },
            ]),
          ),
        ),
    },
    {
      list: () =>
        Promise.resolve([
          payment('p1'),
          payment('p2', { voided: { at: '', by: 'Leidy', reason: 'Error' } }),
        ]),
    },
    { listInvoices: () => Promise.resolve(invoices), invoiceFile },
  );
  return { service, list, invoiceFile };
};
const page = { limit: 20, offset: 0 };

describe('MyOrdersService', () => {
  it('lists only the orders of the client with the session', async () => {
    const { service } = setup([order(), order({ id: 'x', clientId: 'c2' })], {
      w1: 'READY',
    });
    expect(await service.list('account', page)).toEqual({
      total: 1,
      items: [
        {
          id: 'o1',
          number: 'D001',
          receivedAt: '2026-12-28T15:00:00.000Z',
          dueDate: '2026-12-31',
          priority: 'NORMAL',
          state: 'READY',
          patientName: 'Paciente Demo',
          missingInfo: null,
          cancellation: null,
          total: 190_000,
          totalIsFinal: true,
          paymentStatus: 'PARTIAL',
          due: 100_000,
          hasQuoteToAnswer: false,
        },
      ],
    });
  });

  it('shows the detail without anything internal', async () => {
    const { service } = setup([order()], {}, [invoice(1), invoice(2)]);
    const seen = await service.get('account', 'o1');
    expect(seen).toMatchObject({
      state: 'RECEIVED',
      works: [{ id: 'w1', amount: 200_000, state: 'RECEIVED', quote: null }],
      discount: 10_000,
      paid: 90_000,
      payments: [{ id: 'p1', amount: 90_000 }],
      patient: { name: 'Paciente Demo' },
      files: [
        { id: 'a1', position: 1, name: 'boca.stl' },
        { id: 'a2', position: 2, name: null },
      ],
      invoice: { version: 2 },
    });
    const text = JSON.stringify(seen);
    for (const internal of ['Leidy', 'edgar', 'nterna', 'Interno', 'drive'])
      expect(text).not.toContain(internal);
  });

  it('tells what each quote will cost, with Prime, and leaves out the rejected', async () => {
    const price = { status: 'TO_QUOTE', units: 2, amount: null } as const;
    const { service } = setup(
      [
        order({
          priority: 'PRIME',
          procedures: [
            work('w1', {
              quote: 'AWAITING_ANSWER',
              price: { ...price, unitPrice: 50_000 },
            }),
            work('w2', {
              quote: 'NEEDS_VALUE',
              price: { ...price, unitPrice: null },
            }),
            work('w3', { authorization: 'REJECTED' }),
          ],
        }),
      ],
      { w1: 'DELIVERED', w2: 'DELIVERED' },
    );
    const seen = await service.get('account', 'o1');
    expect(seen.works.map((w) => w.quote)).toEqual([
      { amount: 130_000 },
      null,
      null,
    ]);
    expect(seen).toMatchObject({ hasQuoteToAnswer: true, state: 'DELIVERED' });
    expect(seen.works[2].rejected).toBe(true);
  });

  it('never invents what is owed when only the form says it was paid', async () => {
    const due = async (paymentStatus: OrderView['paymentStatus']) => {
      const balance = { ...order().balance, reported: true };
      const { service } = setup([order({ paymentStatus, balance })]);
      return (await service.list('account', page)).items[0].due;
    };
    expect(await due('PAID')).toBe(0);
    expect(await due('PARTIAL')).toBeNull();
    expect(await due('PENDING')).toBe(100_000);
  });

  it('gives the last invoice, once there is one', async () => {
    const none = setup();
    expect((await none.service.get('account', 'o1')).invoice).toBeNull();
    await expect(none.service.invoice('account', 'o1')).rejects.toMatchObject({
      code: 'INVOICE_NOT_FOUND',
    });
    const two = setup([order()], {}, [invoice(1), invoice(2)]);
    await two.service.invoice('account', 'o1');
    expect(two.invoiceFile).toHaveBeenCalledWith('o1', 'f2');
  });

  it('the order of someone else does not exist', async () => {
    const { service, invoiceFile } = setup([order({ clientId: 'c2' })]);
    for (const ask of [
      service.get('account', 'o1'),
      service.invoice('account', 'o1'),
    ])
      await expect(ask).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    expect(invoiceFile).not.toHaveBeenCalled();
  });
});
