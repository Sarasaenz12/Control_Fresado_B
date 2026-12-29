import type { InvoiceView } from '../../billing/index.js';
import type { OrderView } from '../../orders/index.js';
import type { ClientReceiptView, PaymentView } from '../../payments/index.js';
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

const receipt = (
  id: string,
  over: Partial<ClientReceiptView> = {},
): ClientReceiptView => ({
  id,
  name: 'pago.png',
  mimeType: 'image/png',
  sentAt: '2026-12-29T15:00:00.000Z',
  state: 'WAITING',
  rejection: null,
  ...over,
});

const setup = (
  orders: OrderView[] = [order()],
  states: Record<string, WorkProgress['state']> = {},
  invoices: InvoiceView[] = [],
  receipts: ClientReceiptView[] = [],
) => {
  const answer = vi.fn(() => Promise.resolve());
  const send = vi.fn(() => Promise.resolve(receipt('r9')));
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
      listActive: (ids) =>
        Promise.resolve(ids.map((orderId) => ({ ...payment('p1'), orderId }))),
      list: () =>
        Promise.resolve([
          payment('p1'),
          payment('p2', { voided: { at: '', by: 'Leidy', reason: 'Error' } }),
        ]),
    },
    { listInvoices: () => Promise.resolve(invoices), invoiceFile },
    {
      list: () => Promise.resolve(receipts),
      listWaiting: () =>
        Promise.resolve(receipts.map((r) => ({ ...r, orderId: 'o1' }))),
      send,
    },
    { answer },
  );
  return { service, list, invoiceFile, answer, send };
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

  it('gathers the payments, the receipts in review and what is owed', async () => {
    const paid = { ...order().balance, due: 0 };
    const reported = { ...order().balance, reported: true };
    const { service } = setup(
      [
        order(),
        order({ id: 'o2', number: 'D002', balance: paid }),
        order({ id: 'o3', number: 'D003', balance: reported }),
        order({
          id: 'o4',
          number: 'D004',
          cancellation: { at: '', reason: 'No va' },
        }),
        order({ id: 'x', number: 'D009', clientId: 'c2' }),
      ],
      {},
      [],
      [receipt('r1')],
    );
    const seen = await service.listPayments('account');
    expect(seen.owing).toEqual([
      { orderId: 'o1', number: 'D001', due: 100_000 },
      { orderId: 'o3', number: 'D003', due: null },
    ]);
    expect(seen.payments.map((p) => p.number)).toEqual([
      'D001',
      'D002',
      'D003',
      'D004',
    ]);
    expect(seen.payments[0]).toEqual({
      id: 'p1',
      amount: 90_000,
      paidOn: '2026-12-28',
      method: 'TRANSFER',
      orderId: 'o1',
      number: 'D001',
    });
    expect(seen.receipts).toEqual([
      {
        id: 'r1',
        sentAt: '2026-12-29T15:00:00.000Z',
        orderId: 'o1',
        number: 'D001',
      },
    ]);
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

  it('shows the receipts that are not a payment yet, never who reviewed them', async () => {
    const { service } = setup(
      [order()],
      {},
      [],
      [
        receipt('r1'),
        receipt('r2', { state: 'RECORDED' }),
        receipt('r3', {
          state: 'REJECTED',
          rejection: { at: '', by: 'Leidy', reason: 'No se lee' },
        }),
      ],
    );
    const { receipts } = await service.get('account', 'o1');
    expect(receipts.map((r) => [r.id, r.rejection])).toEqual([
      ['r1', null],
      ['r3', 'No se lee'],
    ]);
    expect(JSON.stringify(receipts)).not.toContain('Leidy');
  });

  it('sends a receipt only for an own order', async () => {
    const file = { name: 'pago.png', bytes: Buffer.from('x') };
    const { service, send } = setup([order({ clientId: 'c2' })]);
    await expect(
      service.sendReceipt('account', 'o1', file),
    ).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    expect(send).not.toHaveBeenCalled();
  });

  describe('answering a quote', () => {
    const quoted = work('w1', { quote: 'AWAITING_ANSWER' });
    const accept = { answer: 'ACCEPTED', amount: 260_000 } as const;
    const prime = (over: Partial<OrderView> = {}) =>
      order({ priority: 'PRIME', procedures: [quoted], ...over });

    it('answers in the name of the client, with the amount they saw', async () => {
      const { service, answer } = setup([prime()]);
      await service.answerQuote('account', 'o1', 'w1', accept);
      expect(answer).toHaveBeenCalledWith(
        { orderId: 'o1', procedureId: 'w1', changedById: null },
        { answer: 'ACCEPTED' },
      );
    });

    it.each([
      ['another amount', prime(), { ...accept, amount: 1 }, 'QUOTE_CHANGED'],
      ['no quote', order(), accept, 'QUOTE_NOT_WAITING'],
      [
        'a cancelled order',
        prime({ cancellation: { at: '', reason: 'No va' } }),
        accept,
        'ORDER_CANCELLED',
      ],
      ['other client', prime({ clientId: 'c2' }), accept, 'ORDER_NOT_FOUND'],
    ])('refuses with %s', async (_, theOrder, input, code) => {
      const { service, answer } = setup([theOrder]);
      await expect(
        service.answerQuote('account', 'o1', 'w1', input),
      ).rejects.toMatchObject({ code });
      expect(answer).not.toHaveBeenCalled();
    });

    it('a started work can be accepted, not refused', async () => {
      const { service, answer } = setup([prime()], { w1: 'IN_PRODUCTION' });
      await expect(
        service.answerQuote('account', 'o1', 'w1', {
          ...accept,
          answer: 'REJECTED',
        }),
      ).rejects.toMatchObject({ code: 'QUOTE_ALREADY_STARTED' });
      await service.answerQuote('account', 'o1', 'w1', accept);
      expect(answer).toHaveBeenCalledOnce();
    });

    it('a work of another order does not exist', async () => {
      const { service } = setup([prime()]);
      await expect(
        service.answerQuote('account', 'o1', 'otro', accept),
      ).rejects.toMatchObject({ code: 'PROCEDURE_NOT_FOUND' });
    });
  });
});
