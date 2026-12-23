import bcrypt from 'bcryptjs';
import type request from 'supertest';
import { PASSWORD, startE2eApp } from './helpers/e2e-app.js';

type Card = {
  orderNumber: string;
  orderId: string;
  procedureId: string;
  technician: { id: string; name: string } | null;
};

describe('Technician of an order (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let first: string;
  let second: string;
  const tokens: Record<string, string> = {};
  const api = () => e2e.api();
  const as = (who: string, req: request.Test) =>
    req.set('Authorization', `Bearer ${tokens[who]}`);

  const addUser = async (who: string, role: 'RECEPTION' | 'TECHNICIAN') => {
    const { id } = await e2e.prisma.user.create({
      data: {
        email: `${who}@test.lab`,
        name: who,
        role,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
    });
    tokens[who] = (await e2e.login(`${who}@test.lab`)).body.accessToken;
    return id;
  };
  const createOrder = async (number: string) =>
    (
      await e2e
        .asAdmin(api().post('/api/orders'))
        .send({
          number,
          client: 'Cliente Demo',
          area: 'LAB',
          procedures: [{ workType: 'Corona', pieces: 1 }],
        })
        .expect(201)
    ).body as { id: string; technicianId: string | null };
  const board = async (who: string) => {
    const { body } = await as(who, api().get('/api/production/board')).expect(
      200,
    );
    return (Object.values(body) as Card[][])
      .flat()
      .sort((a, b) => a.orderNumber.localeCompare(b.orderNumber));
  };
  const numbers = async (who: string) =>
    (await board(who)).map((c) => c.orderNumber);
  const assign = (who: string, orderId: string, technicianId: string) =>
    as(who, api().put(`/api/production/orders/${orderId}/technician`)).send({
      technicianId,
    });

  beforeAll(async () => {
    e2e = await startE2eApp();
    tokens.admin = e2e.adminToken;
    tokens.first = e2e.techToken;
    first = (
      await e2e.prisma.user.findUniqueOrThrow({
        where: { email: 'tech@test.lab' },
      })
    ).id;
    await addUser('leidy', 'RECEPTION');
  });
  afterAll(() => e2e.close());

  it('with only one technician a new order is his; with two, someone assigns it', async () => {
    expect((await createOrder('1')).technicianId).toBe(first);
    second = await addUser('second', 'TECHNICIAN');
    expect((await createOrder('2')).technicianId).toBeNull();

    expect(await numbers('first')).toEqual(['00001']);
    expect(await numbers('second')).toEqual([]);
    expect(
      (await board('leidy')).map((c) => [c.orderNumber, c.technician?.name]),
    ).toEqual([
      ['00001', 'Tech'],
      ['00002', undefined],
    ]);
  });

  it('reception assigns and changes the technician; the work stays where it was and it is logged', async () => {
    const [mine, loose] = await board('leidy');
    const list = await as(
      'leidy',
      api().get('/api/production/technicians'),
    ).expect(200);
    expect(list.body).toEqual([
      { id: second, name: 'second' },
      { id: first, name: 'Tech' },
    ]);

    await assign('leidy', loose!.orderId, second).expect(204);
    expect(await numbers('second')).toEqual(['00002']);
    await assign('leidy', loose!.orderId, second).expect(422);

    const move = (who: string, card: Card, state: string) =>
      as(
        who,
        api().put(
          `/api/production/orders/${card.orderId}/procedures/${card.procedureId}/state`,
        ),
      ).send({ state });
    await move('first', mine!, 'READY').expect(200);
    await move('second', mine!, 'IN_PRODUCTION').expect(403);
    await assign('leidy', mine!.orderId, second).expect(204);
    const { body } = await as(
      'second',
      api().get('/api/production/board'),
    ).expect(200);
    expect(body.READY.map((c: Card) => c.orderNumber)).toEqual(['00001']);
    expect(
      await e2e.prisma.auditEntry.findFirst({
        where: {
          action: 'ORDER_TECHNICIAN_ASSIGNED',
          entityId: mine!.orderId,
        },
      }),
    ).toMatchObject({
      before: { technician: 'Tech' },
      after: { technician: 'second' },
    });

    // Entregada completa ya no cambia de técnico.
    await move('second', mine!, 'DELIVERED').expect(200);
    await assign('leidy', mine!.orderId, first).expect(422);
  });

  it('only reception and administration assign, and only to an active technician', async () => {
    const [card] = await board('leidy');
    await assign('second', card!.orderId, first).expect(403);
    await as('second', api().get('/api/production/technicians')).expect(403);
    const admin = await e2e.prisma.user.findUniqueOrThrow({
      where: { email: 'admin@test.lab' },
    });
    await assign('admin', card!.orderId, admin.id).expect(422);
  });

  it('the orders of a technician turned off are left without one', async () => {
    await e2e
      .asAdmin(api().patch(`/api/users/${second}`))
      .send({ active: false })
      .expect(200);
    const [card] = await board('leidy');
    expect(card).toMatchObject({ orderNumber: '00002', technician: null });
    await assign('admin', card!.orderId, first).expect(204);
    expect(await numbers('first')).toEqual(['00002']);
  });
});
