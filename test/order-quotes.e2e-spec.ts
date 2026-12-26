import bcrypt from 'bcryptjs';
import type request from 'supertest';
import { PASSWORD, startE2eApp } from './helpers/e2e-app.js';

type Order = {
  id: string;
  procedures: { id: string; workType: string }[];
  pricing: { total: number };
};

describe('Quotes (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let reception: string;
  let order: Order;
  const api = () => e2e.api();
  const as = (token: string, req: request.Test) =>
    req.set('Authorization', `Bearer ${token}`);
  const leidy = (req: request.Test) => as(reception, req);
  const work = (name: string) =>
    order.procedures.find((p) => p.workType === name)!.id;
  const quote = (name: string) =>
    `/api/orders/${order.id}/procedures/${work(name)}/quote`;
  const move = (name: string, state: string) =>
    as(
      e2e.techToken,
      api().put(
        `/api/production/orders/${order.id}/procedures/${work(name)}/state`,
      ),
    ).send({ state });
  const waiting = async () =>
    (await leidy(api().get('/api/orders?quote=WAITING')).expect(200)).body
      .total as number;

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
    const client = await e2e.prisma.client.create({
      data: { name: 'Dra. Demo', type: 'DOCTOR' },
    });
    order = (
      await leidy(api().post('/api/orders'))
        .send({
          number: '1',
          clientId: client.id,
          area: 'LAB',
          procedures: [
            { workType: 'Barra', pieces: 1 },
            { workType: 'Puente', pieces: 1 },
          ],
        })
        .expect(201)
    ).body;
  });
  afterAll(() => e2e.close());

  it('waits without a value, and moves once the client accepts', async () => {
    expect(await waiting()).toBe(1);
    expect((await move('Barra', 'IN_PRODUCTION').expect(422)).body.code).toBe(
      'PROCEDURE_NOT_AUTHORIZED',
    );
    await leidy(api().put(quote('Barra')))
      .send({ unitPrice: 900_000 })
      .expect(200);
    const { body } = await leidy(api().post(`${quote('Barra')}/answer`))
      .send({ answer: 'ACCEPTED' })
      .expect(200);
    expect((body as Order).pricing.total).toBe(900_000);
    await move('Barra', 'IN_PRODUCTION').expect(200);
  });

  it('a new value after the answer waits again and does not stop the work', async () => {
    const changed = { unitPrice: 1_100_000 };
    expect(
      (
        await leidy(api().put(quote('Barra')))
          .send(changed)
          .expect(422)
      ).body.code,
    ).toBe('QUOTE_REASON_REQUIRED');
    await leidy(api().put(quote('Barra')))
      .send({ ...changed, reason: 'Una pieza más' })
      .expect(200);
    await move('Barra', 'READY').expect(200);
    expect(
      (
        await leidy(api().post(`${quote('Barra')}/answer`))
          .send({ answer: 'REJECTED' })
          .expect(422)
      ).body.code,
    ).toBe('QUOTE_ALREADY_STARTED');
    await e2e
      .asAdmin(api().post(`${quote('Barra')}/answer`))
      .send({ answer: 'APPROVED', reason: 'Lo confirmó por teléfono' })
      .expect(200);
  });

  it('reception rejects a work only through its quote', async () => {
    await leidy(
      api().put(
        `/api/orders/${order.id}/procedures/${work('Puente')}/authorization`,
      ),
    )
      .send({ authorization: 'REJECTED' })
      .expect(403);
    await leidy(api().put(quote('Puente')))
      .send({ unitPrice: 500_000 })
      .expect(200);
    const { body } = await leidy(api().post(`${quote('Puente')}/answer`))
      .send({ answer: 'REJECTED' })
      .expect(200);
    expect((body as Order).pricing.total).toBe(1_100_000);
    expect(await waiting()).toBe(0);
  });

  it('keeps who, the values, the answers and the reasons', async () => {
    const log = await e2e.prisma.auditEntry.findMany({
      where: { entityId: order.id, action: { startsWith: 'ORDER_QUOTE' } },
      orderBy: { occurredAt: 'asc' },
      select: { before: true, after: true, reason: true },
    });
    const bar = 'Barra · 1 pieza';
    expect(log.slice(0, 4)).toEqual([
      {
        before: { work: bar, unitPrice: null },
        after: { work: bar, unitPrice: 900_000 },
        reason: null,
      },
      {
        before: null,
        after: { work: bar, unitPrice: 900_000, answer: 'ACCEPTED' },
        reason: null,
      },
      {
        before: { work: bar, unitPrice: 900_000 },
        after: { work: bar, unitPrice: 1_100_000 },
        reason: 'Una pieza más',
      },
      {
        before: null,
        after: { work: bar, unitPrice: 1_100_000, answer: 'APPROVED' },
        reason: 'Lo confirmó por teléfono',
      },
    ]);
  });

  it('the technician sees that it waits, never the value', async () => {
    await as(e2e.techToken, api().put(quote('Barra')))
      .send({ unitPrice: 1 })
      .expect(403);
    const board = await as(
      e2e.techToken,
      api().get('/api/production/board'),
    ).expect(200);
    expect(board.text).not.toMatch(/unitPrice|1100000|quote"/i);
  });
});
