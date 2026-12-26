import bcrypt from 'bcryptjs';
import type request from 'supertest';
import { PASSWORD, startE2eApp } from './helpers/e2e-app.js';

type Order = {
  id: string;
  procedures: { id: string; price: Record<string, unknown> }[];
  pricing: Record<string, unknown>;
};

describe('Price of an order (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let reception: string;
  let order: Order;
  const api = () => e2e.api();
  const leidy = (req: request.Test) =>
    req.set('Authorization', `Bearer ${reception}`);
  const version = (price: number) => ({
    name: 'Corona Demo',
    description: 'Descripción',
    note: null,
    facts: [],
    price,
    active: true,
  });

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
    await e2e
      .asAdmin(api().post('/api/products'))
      .send({
        category: 'CROWN',
        material: null,
        aestheticLevel: null,
        versions: { DOCTOR: version(100_000) },
      })
      .expect(201);
    const client = await e2e.prisma.client.create({
      data: { code: 'CD001', name: 'Dra. Demo', type: 'DOCTOR' },
    });
    order = (
      await leidy(api().post('/api/orders'))
        .send({
          number: '1',
          clientId: client.id,
          area: 'LAB',
          priority: 'PRIME',
          procedures: [
            { workType: 'Corona Demo', pieces: 1, teeth: '11,12,13' },
          ],
        })
        .expect(201)
    ).body;
  });
  afterAll(() => e2e.close());

  const url = () => `/api/orders/${order.id}`;
  const units = () => `${url()}/procedures/${order.procedures[0]!.id}/units`;

  it('charges per tooth with the client price, plus Prime', () => {
    expect(order.procedures[0]!.price).toEqual({
      status: 'PRICED',
      units: 3,
      unitPrice: 100_000,
      amount: 300_000,
    });
    expect(order.pricing).toEqual({
      subtotal: 300_000,
      prime: 90_000,
      discount: null,
      total: 390_000,
      toQuote: 0,
      unpriced: 0,
    });
  });

  it('reception corrects the quantity, never the discount; Camila does it with a reason', async () => {
    const corrected = await leidy(api().put(units()))
      .send({ units: 2 })
      .expect(200);
    expect((corrected.body as Order).pricing.total).toBe(260_000);

    const discount = { amount: 60_000, reason: 'Demora' };
    await leidy(api().put(`${url()}/discount`))
      .send(discount)
      .expect(403);
    await leidy(api().delete(`${url()}/discount`)).expect(403);
    const { body } = await e2e
      .asAdmin(api().put(`${url()}/discount`))
      .send(discount)
      .expect(200);
    expect((body as Order).pricing).toMatchObject({ discount, total: 200_000 });

    const log = await e2e.prisma.auditEntry.findMany({
      where: {
        entityId: order.id,
        action: { in: ['ORDER_UNITS_CHANGED', 'ORDER_DISCOUNT_CHANGED'] },
      },
      orderBy: { occurredAt: 'asc' },
      select: { action: true, before: true, after: true, reason: true },
    });
    const work = 'Corona Demo · 1 pieza · dientes 11,12,13';
    expect(log).toEqual([
      {
        action: 'ORDER_UNITS_CHANGED',
        before: { work, units: 3 },
        after: { work, units: 2 },
        reason: null,
      },
      {
        action: 'ORDER_DISCOUNT_CHANGED',
        before: { discount: null },
        after: { discount: 60_000 },
        reason: 'Demora',
      },
    ]);
    const { body: after } = await e2e
      .asAdmin(api().delete(`${url()}/discount`))
      .expect(200);
    expect((after as Order).pricing.discount).toBeNull();
  });

  it('reception prices an old work that has none, once and with its trace', async () => {
    const old = await e2e.prisma.order.create({
      data: {
        number: '00026',
        client: 'Cliente Demo',
        area: 'LAB',
        procedures: { create: { workType: 'Corona vieja', pieces: 2 } },
      },
      include: { procedures: true },
    });
    const price = `/api/orders/${old.id}/procedures/${old.procedures[0]!.id}/price`;
    await leidy(api().put(price)).send({ unitPrice: 0 }).expect(400);
    const { body } = await leidy(api().put(price))
      .send({ unitPrice: 90_000 })
      .expect(200);
    expect((body as Order).pricing).toMatchObject({
      total: 180_000,
      unpriced: 0,
    });
    const again = await leidy(api().put(price))
      .send({ unitPrice: 80_000 })
      .expect(422);
    expect(again.body.code).toBe('PRICE_ALREADY_SET');
    expect(
      await e2e.prisma.auditEntry.findFirst({
        where: { entityId: old.id, action: 'ORDER_PRICE_SET' },
        select: { before: true, after: true },
      }),
    ).toEqual({
      before: { work: 'Corona vieja · 2 piezas', price: null },
      after: { work: 'Corona vieja · 2 piezas', price: 90_000 },
    });
    await e2e.asTech(api().put(price)).send({ unitPrice: 70_000 }).expect(403);
  });

  it('the laboratory technician never receives prices', async () => {
    const asTech = (req: request.Test) =>
      req.set('Authorization', `Bearer ${e2e.techToken}`);
    await asTech(api().get(url())).expect(403);
    await asTech(api().put(units())).send({ units: 1 }).expect(403);
    const board = await asTech(api().get('/api/production/board')).expect(200);
    expect(board.text).toContain('Corona Demo');
    expect(board.text).not.toMatch(/price|unitPrice|100000|discount/i);
  });
});
