import bcrypt from 'bcryptjs';
import type request from 'supertest';
import { VerificationLookup } from '../src/modules/verification/index.js';
import { PASSWORD, startE2eApp } from './helpers/e2e-app.js';

type Card = { procedureId: string; changed: string | null };
type Order = {
  id: string;
  countablePieces: number;
  procedures: { id: string; workType: string }[];
};

describe('Editing the works of an order (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let reception: string;
  let order: Order;
  const api = () => e2e.api();
  const as = (token: string, req: request.Test) =>
    req.set('Authorization', `Bearer ${token}`);
  const leidy = (req: request.Test) => as(reception, req);
  const works = (id = order.id) => `/api/orders/${id}/procedures`;
  const crown = () => order.procedures[0]!.id;
  const move = (procedureId: string, state: string) =>
    e2e
      .asAdmin(
        api().put(
          `/api/production/orders/${order.id}/procedures/${procedureId}/state`,
        ),
      )
      .send({ state })
      .expect(200);
  const card = async (procedureId: string) => {
    const { body } = await as(
      e2e.techToken,
      api().get('/api/production/board'),
    ).expect(200);
    return (Object.values(body) as Card[][])
      .flat()
      .find((c) => c.procedureId === procedureId);
  };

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
    order = (
      await leidy(api().post('/api/orders'))
        .send({
          number: '1',
          client: 'Cliente Demo',
          area: 'LAB',
          procedures: [
            { workType: 'Corona', pieces: 1, teeth: '11', color: 'A1' },
          ],
        })
        .expect(201)
    ).body;
  });
  afterAll(() => e2e.close());

  it('reception adds, changes and removes works, and each change is logged', async () => {
    const added = await leidy(api().post(works()))
      .send({ workType: ' Carilla ', pieces: 2 })
      .expect(201);
    expect(added.body.countablePieces).toBe(3);
    const veneer = (added.body as Order).procedures.find(
      (p) => p.workType === 'Carilla',
    )!;

    await leidy(api().put(`${works()}/${veneer.id}`))
      .send({ workType: 'Carilla', pieces: 3, teeth: '12,13,14' })
      .expect(200);
    // En Recibida nadie lo ha empezado: no hay nada que avisar.
    expect(await card(veneer.id)).toMatchObject({
      pieces: 3,
      teeth: '12,13,14',
      changed: null,
    });

    const { body } = await leidy(
      api().delete(`${works()}/${veneer.id}`),
    ).expect(200);
    expect(body.procedures).toHaveLength(1);
    expect(await card(veneer.id)).toBeUndefined();
    await leidy(api().delete(`${works()}/${veneer.id}`)).expect(404);

    const log = await e2e.prisma.auditEntry.findMany({
      where: { entityId: order.id, action: { startsWith: 'ORDER_WORK' } },
      orderBy: { occurredAt: 'asc' },
      select: { action: true, before: true, after: true },
    });
    expect(log).toEqual([
      {
        action: 'ORDER_WORK_ADDED',
        before: null,
        after: { work: 'Carilla · 2 piezas' },
      },
      {
        action: 'ORDER_WORK_EDITED',
        before: { work: 'Carilla · 2 piezas' },
        after: { work: 'Carilla · 3 piezas · dientes 12,13,14' },
      },
      {
        action: 'ORDER_WORK_REMOVED',
        before: { work: 'Carilla · 3 piezas · dientes 12,13,14' },
        after: null,
      },
    ]);
  });

  it('a change while it is being made is marked for the technician until he moves it', async () => {
    const base = { workType: 'Corona', pieces: 1, teeth: '11' };
    await move(crown(), 'IN_PRODUCTION');
    await leidy(api().put(`${works()}/${crown()}`))
      .send({ ...base, color: 'A2' })
      .expect(200);
    await leidy(api().put(`${works()}/${crown()}`))
      .send({ ...base, teeth: '12', color: 'A2' })
      .expect(200);
    expect((await card(crown()))?.changed).toBe(
      'color: A1 → A2; dientes: 11 → 12',
    );
    await move(crown(), 'READY');
    expect((await card(crown()))?.changed).toBeNull();
  });

  it('rejects a finished work, the last one, an unchanged one and a cancelled order', async () => {
    const put = (pieces = 1) =>
      leidy(api().put(`${works()}/${crown()}`)).send({
        workType: 'Corona',
        pieces,
        teeth: '12',
        color: 'A2',
      });
    expect((await put(2).expect(422)).body.code).toBe('WORK_ALREADY_DONE');
    await move(crown(), 'RECEIVED');
    expect((await put().expect(422)).body.code).toBe('WORK_UNCHANGED');
    const last = await leidy(api().delete(`${works()}/${crown()}`)).expect(422);
    expect(last.body.code).toBe('ORDER_NEEDS_A_WORK');

    const admin = await e2e.prisma.user.findUniqueOrThrow({
      where: { email: 'admin@test.lab' },
    });
    await e2e.prisma.order.update({
      where: { id: order.id },
      data: {
        cancelledAt: new Date(),
        cancelReason: 'Prueba',
        cancelledById: admin.id,
      },
    });
    expect((await put(2).expect(422)).body.code).toBe('ORDER_CANCELLED');
  });

  it('a work that already has a disc is not removed', async () => {
    const other = (
      await leidy(api().post('/api/orders'))
        .send({
          number: '2',
          client: 'Cliente Demo',
          area: 'LAB',
          procedures: [
            { workType: 'Corona', pieces: 1 },
            { workType: 'Carilla', pieces: 1 },
          ],
        })
        .expect(201)
    ).body as Order;
    vi.spyOn(e2e.app.get(VerificationLookup), 'validPieces').mockResolvedValue(
      new Map([[other.procedures[0]!.id, 1]]),
    );
    const { body } = await leidy(
      api().delete(`${works(other.id)}/${other.procedures[0]!.id}`),
    ).expect(422);
    expect(body.code).toBe('WORK_HAS_DISC');
  });

  it('the technician does not edit orders', () =>
    as(e2e.techToken, api().post(works()))
      .send({ workType: 'Corona', pieces: 1 })
      .expect(403));
});
