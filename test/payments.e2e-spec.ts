import bcrypt from 'bcryptjs';
import type request from 'supertest';
import { PASSWORD, startE2eApp } from './helpers/e2e-app.js';

describe('Payments (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let reception: string;
  const api = () => e2e.api();
  const leidy = (req: request.Test) =>
    req.set('Authorization', `Bearer ${reception}`);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
  }).format(new Date());
  const payment = (amount: number, over = {}) => ({
    amount,
    paidOn: today,
    method: 'TRANSFER',
    ...over,
  });
  const pay = (orderId: string, body: object) =>
    leidy(api().post(`/api/orders/${orderId}/payments`)).send(body);
  const orderOf = async (id: string) =>
    (await leidy(api().get(`/api/orders/${id}`)).expect(200)).body;
  const numbersIn = async (group: string) =>
    (
      await leidy(api().get(`/api/payments/${group}/orders`)).expect(200)
    ).body.items.map((o: { number: string }) => o.number);

  /** Una orden de 300.000 (sin precio, si no se pide). */
  const order = async (number: string, over = {}, unitPrice?: number | null) =>
    (
      await e2e.prisma.order.create({
        data: {
          number,
          client: 'Cliente Demo',
          area: 'LAB',
          procedures: {
            create: {
              workType: 'Corona',
              pieces: 1,
              unitPrice: unitPrice === undefined ? 300_000 : unitPrice,
            },
          },
          ...over,
        },
      })
    ).id;

  beforeAll(async () => {
    e2e = await startE2eApp();
    await e2e.prisma.user.create({
      data: {
        email: 'leidy@test.lab',
        name: 'Leidy',
        role: 'RECEPTION',
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
    });
    reception = (await e2e.login('leidy@test.lab')).body.accessToken;
  });
  afterAll(() => e2e.close());

  it('goes from pending to partial to paid, and says what is left', async () => {
    const id = await order('00101');
    expect(await orderOf(id)).toMatchObject({
      paymentStatus: 'PENDING',
      balance: { paid: 0, due: 300_000, toHalf: 150_000 },
    });
    const { body } = await pay(
      id,
      payment(150_000, { reference: ' Nequi  123 ' }),
    ).expect(201);
    expect(body).toMatchObject({
      amount: 150_000,
      paidOn: today,
      reference: 'Nequi 123',
      createdBy: 'Leidy',
      voided: null,
      receipt: null,
    });
    expect(await orderOf(id)).toMatchObject({
      paymentStatus: 'PARTIAL',
      balance: { paid: 150_000, due: 150_000, toHalf: 0 },
    });
    await pay(id, payment(150_000, { method: 'CASH' })).expect(201);
    expect(await orderOf(id)).toMatchObject({
      paymentStatus: 'PAID',
      balance: { due: 0 },
    });
    expect((await pay(id, payment(1)).expect(422)).body.code).toBe(
      'ORDER_ALREADY_PAID',
    );
  });

  it('never charges more than what is owed, not even with two clicks', async () => {
    const id = await order('00102');
    expect((await pay(id, payment(300_001)).expect(422)).body.code).toBe(
      'PAYMENT_TOO_HIGH',
    );
    const codes = (
      await Promise.all([pay(id, payment(300_000)), pay(id, payment(300_000))])
    ).map((r) => r.status);
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect((await orderOf(id)).balance.paid).toBe(300_000);
  });

  it('a void stays in sight, stops counting and is written in the history', async () => {
    const id = await order('00103');
    const { body } = await pay(id, payment(100_000)).expect(201);
    const url = `/api/orders/${id}/payments/${body.id}/void`;
    await leidy(api().post(url)).send({ reason: 'x' }).expect(422);
    await leidy(api().post(url))
      .send({ reason: 'Era de otra orden' })
      .expect(200);
    await leidy(api().post(url)).send({ reason: 'Otra vez' }).expect(409);
    const list = (
      await leidy(api().get(`/api/orders/${id}/payments`)).expect(200)
    ).body;
    expect(list).toHaveLength(1);
    expect(list[0].voided).toMatchObject({
      by: 'Leidy',
      reason: 'Era de otra orden',
    });
    expect((await orderOf(id)).paymentStatus).toBe('PENDING');
    const history = (
      await e2e
        .asAdmin(api().get(`/api/audit?entity=Order&entityId=${id}`))
        .expect(200)
    ).body.items.map((e: { action: string }) => e.action);
    expect(history).toEqual(
      expect.arrayContaining([
        'ORDER_PAYMENT_RECORDED',
        'ORDER_PAYMENT_VOIDED',
      ]),
    );
  });

  it('keeps the receipt, optional and only a PDF or a picture', async () => {
    const id = await order('00104');
    const { body } = await pay(id, payment(50_000)).expect(201);
    const url = `/api/orders/${id}/payments/${body.id}/receipt`;
    await leidy(api().get(url)).expect(404);
    await leidy(api().put(url))
      .attach('file', Buffer.from('MZ not a picture'), 'foto.png')
      .expect(422);
    const saved = await leidy(api().put(url))
      .attach('file', Buffer.from('%PDF-1.7 demo'), 'pago.pdf')
      .expect(200);
    expect(saved.body.receipt).toEqual({
      name: 'pago.pdf',
      mimeType: 'application/pdf',
    });
    const file = await leidy(api().get(url)).expect(200);
    expect(file.headers['content-type']).toContain('application/pdf');
  });

  it('believes the order form until the first payment, and has no ceiling without a price', async () => {
    const reported = await order('D001', { paymentStatus: 'PAID' });
    expect(await orderOf(reported)).toMatchObject({
      paymentStatus: 'PAID',
      balance: { reported: true },
    });
    await pay(reported, payment(100_000)).expect(201);
    expect(await orderOf(reported)).toMatchObject({
      paymentStatus: 'PARTIAL',
      balance: { reported: false },
    });
    const unpriced = await order('00105', {}, null);
    await pay(unpriced, payment(80_000)).expect(201);
    expect((await orderOf(unpriced)).paymentStatus).toBe('PARTIAL');
  });

  it('a cancelled order takes no more payments and shows what to give back', async () => {
    const id = await order('00106');
    await pay(id, payment(80_000)).expect(201);
    await e2e.prisma.order.update({
      where: { id },
      data: {
        cancelledAt: new Date(),
        cancelReason: 'No va',
        cancelledById: 'x',
      },
    });
    expect((await pay(id, payment(10_000)).expect(422)).body.code).toBe(
      'ORDER_CANCELLED',
    );
    expect((await orderOf(id)).balance.toReturn).toBe(80_000);
    expect(await numbersIn('REFUND')).toEqual(['00106']);
  });

  it('lists the orders by what they owe', async () => {
    expect((await numbersIn('PAID')).sort()).toEqual(['00101', '00102']);
    expect(await numbersIn('PENDING')).toEqual(['00103']);
    expect((await numbersIn('PARTIAL')).sort()).toEqual([
      '00104',
      '00105',
      'D001',
    ]);
    expect(
      (await leidy(api().get('/api/payments/counts')).expect(200)).body,
    ).toEqual({
      OWED: 4,
      PENDING: 1,
      PARTIAL: 3,
      PAID: 2,
      REFUND: 1,
      TO_REVIEW: 0,
    });
  });

  it('refuses a future date, an unexplained method and bad amounts', async () => {
    const id = await order('00107');
    const code = async (body: object) =>
      (await pay(id, body).expect(422)).body.code;
    expect(await code(payment(10, { paidOn: '2999-01-01' }))).toBe(
      'PAYMENT_IN_FUTURE',
    );
    expect(await code(payment(10, { method: 'OTHER' }))).toBe(
      'PAYMENT_REFERENCE_REQUIRED',
    );
    await pay(id, payment(0)).expect(400);
    await pay(id, payment(10, { paidOn: '2026-02-31' })).expect(400);
  });

  it('is closed to anonymous (401) and technicians (403)', async () => {
    const id = await order('00108');
    for (const url of [
      '/api/payments/counts',
      '/api/payments/OWED/orders',
      `/api/orders/${id}/payments`,
    ]) {
      await api().get(url).expect(401);
      await e2e.asTech(api().get(url)).expect(403);
    }
    await e2e
      .asTech(api().post(`/api/orders/${id}/payments`))
      .send(payment(10))
      .expect(403);
  });
});
