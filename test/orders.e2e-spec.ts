import { keysOf, startE2eApp } from './helpers/e2e-app.js';

const ORDERS = '/api/orders';

describe('Orders (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  const api = () => e2e.api();
  let withQuote: string;

  beforeAll(async () => {
    e2e = await startE2eApp();
    // Datos ficticios: sin pacientes ni clínicas reales.
    const make = (
      number: string,
      client: string,
      extra: {
        area: 'LAB' | 'CLINIC';
        priority?: 'NORMAL' | 'PRIME';
        paymentStatus?: 'PENDING' | 'PARTIAL' | 'PAID';
      },
      procedures: {
        workType: string;
        pieces: number;
        authorization?: 'AUTHORIZED' | 'PENDING_QUOTE' | 'REJECTED';
      }[],
      receivedAt: string,
    ) =>
      e2e.prisma.order.create({
        data: {
          number,
          client,
          receivedAt: new Date(receivedAt),
          ...extra,
          procedures: { create: procedures },
        },
      });
    await make(
      '00001',
      'Cliente Alfa',
      { area: 'LAB' },
      [{ workType: 'Corona', pieces: 2 }],
      '2026-12-01T10:00:00Z',
    );
    withQuote = (
      await make(
        '00002',
        'Cliente Beta',
        { area: 'CLINIC', priority: 'PRIME', paymentStatus: 'PARTIAL' },
        [
          { workType: 'Corona', pieces: 2 },
          { workType: 'Puente', pieces: 3, authorization: 'PENDING_QUOTE' },
          { workType: 'Carilla', pieces: 4, authorization: 'REJECTED' },
        ],
        '2026-12-03T10:00:00Z',
      )
    ).id;
    await make(
      '00003',
      'Cliente Alfa Dos',
      { area: 'LAB' },
      [{ workType: 'Puente', pieces: 1 }],
      '2026-12-02T10:00:00Z',
    );
  });
  afterAll(() => e2e.close());

  const numbers = async (query: string) =>
    (
      (await e2e.asAdmin(api().get(`${ORDERS}${query}`)).expect(200)).body
        .items as { number: string }[]
    ).map((o) => o.number);

  it('is closed to anonymous (401) and technicians (403): Edgar only sees the board', async () => {
    await api().get(ORDERS).expect(401);
    await e2e.asTech(api().get(ORDERS)).expect(403);
  });

  it('lists the newest first with the total', async () => {
    const res = await e2e.asAdmin(api().get(ORDERS)).expect(200);
    expect(res.body.items.map((o: { number: string }) => o.number)).toEqual([
      '00002',
      '00003',
      '00001',
    ]);
    expect(res.body.total).toBe(3);
    expect(await numbers('?limit=1&offset=1')).toEqual(['00003']);
  });

  it('by urgency: Prime first, then the oldest; an unknown sort is 400', async () => {
    expect(await numbers('?sort=urgency')).toEqual(['00002', '00001', '00003']);
    expect(await numbers('?sort=urgency&limit=1&offset=1')).toEqual(['00001']);
    await e2e.asAdmin(api().get(`${ORDERS}?sort=due`)).expect(400);
  });

  it('filters by area, priority, authorization, number and client', async () => {
    expect(await numbers('?area=CLINIC')).toEqual(['00002']);
    expect(await numbers('?priority=PRIME')).toEqual(['00002']);
    expect(await numbers('?authorization=PENDING_QUOTE')).toEqual(['00002']);
    expect(await numbers('?number=0003')).toEqual(['00003']);
    expect(
      (await numbers('?client=alfa')).sort((a: string, b: string) =>
        a.localeCompare(b),
      ),
    ).toEqual(['00001', '00003']);
    expect(await numbers('?area=LAB&client=alfa%20dos')).toEqual(['00003']);
  });

  it('rejects an invalid filter (400)', async () => {
    await e2e.asAdmin(api().get(`${ORDERS}?area=MOON`)).expect(400);
    await e2e.asAdmin(api().get(`${ORDERS}?limit=0`)).expect(400);
    await e2e.asAdmin(api().get(`${ORDERS}?limit=999`)).expect(400);
  });

  it('shows one order with its procedures, countable pieces (rejected out) and the pending quote', async () => {
    const res = await e2e
      .asAdmin(api().get(`${ORDERS}/${withQuote}`))
      .expect(200);
    expect(res.body).toMatchObject({
      number: '00002',
      area: 'CLINIC',
      priority: 'PRIME',
      paymentStatus: 'PARTIAL',
      countablePieces: 5,
      pendingQuote: true,
    });
    expect(keysOf(res.body)).toEqual([
      'area',
      'balance',
      'cancellation',
      'client',
      'clientId',
      'countablePieces',
      'dueDate',
      'fromCatalog',
      'id',
      'missingInfo',
      'number',
      'paymentStatus',
      'pendingQuote',
      'pricing',
      'priority',
      'procedures',
      'receivedAt',
      'technicianId',
    ]);
    expect(
      res.body.procedures
        .map((p: { authorization: string }) => p.authorization)
        .sort((a: string, b: string) => a.localeCompare(b)),
    ).toEqual(['AUTHORIZED', 'PENDING_QUOTE', 'REJECTED']);
  });

  it('an unknown order is 404 and a malformed id is 400', async () => {
    await e2e
      .asAdmin(api().get(`${ORDERS}/123e4567-e89b-12d3-a456-426614174000`))
      .expect(404);
    await e2e.asAdmin(api().get(`${ORDERS}/nope`)).expect(400);
  });

  describe('manual creation', () => {
    const create = (body: object) => e2e.asAdmin(api().post(ORDERS)).send(body);
    const valid = {
      number: '41',
      client: 'Cliente Manual',
      area: 'CLINIC',
      procedures: [
        { workType: 'Corona', pieces: 2 },
        { workType: 'Puente', pieces: 3 },
      ],
    };

    it('creates an order: area chosen, five-digit number, normal priority, authorized procedures', async () => {
      const res = await create(valid).expect(201);
      expect(res.body).toMatchObject({
        number: '00041',
        area: 'CLINIC',
        priority: 'NORMAL',
        paymentStatus: 'PENDING',
        countablePieces: 5,
        pendingQuote: false,
      });
      expect(
        res.body.procedures.map(
          (p: { authorization: string }) => p.authorization,
        ),
      ).toEqual(['AUTHORIZED', 'AUTHORIZED']);
      const stored = await e2e
        .asAdmin(api().get(`${ORDERS}/${res.body.id}`))
        .expect(200);
      expect(stored.body.number).toBe('00041');
    });

    it('takes a procedure named as any catalog product (up to 120 characters)', async () => {
      const named = (length: number) => [
        { workType: 'P'.repeat(length), pieces: 1 },
      ];
      const res = await create({
        ...valid,
        number: '143',
        procedures: named(120),
      }).expect(201);
      expect(res.body.procedures[0].workType).toHaveLength(120);
      await create({ ...valid, number: '144', procedures: named(121) }).expect(
        400,
      );
    });

    it('requires the area (no default) and at least one procedure', async () => {
      const { area: _area, ...withoutArea } = valid;
      await create({ ...withoutArea, number: '42' }).expect(400);
      await create({ ...valid, number: '42', area: 'MOON' }).expect(400);
      await create({ ...valid, number: '42', procedures: [] }).expect(400);
      await create({
        ...valid,
        number: '42',
        procedures: [{ workType: 'Corona', pieces: 0 }],
      }).expect(400);
      expect(await e2e.prisma.order.count({ where: { number: '00042' } })).toBe(
        0,
      );
    });

    it('rejects a duplicate number written with other zeros (409) and an invalid number (422)', async () => {
      expect(
        (await create({ ...valid, number: '00041' }).expect(409)).body.code,
      ).toBe('ORDER_NUMBER_TAKEN');
      expect(
        (await create({ ...valid, number: '41' }).expect(409)).body.code,
      ).toBe('ORDER_NUMBER_TAKEN');
      expect(
        (await create({ ...valid, number: 'JG' }).expect(422)).body.code,
      ).toBe('ORDER_NUMBER_INVALID');
      expect(await e2e.prisma.order.count({ where: { number: '00041' } })).toBe(
        1,
      );
    });

    it('concurrency: two simultaneous creations of the same number — one wins and no half order remains', async () => {
      const statuses = (
        await Promise.all([
          create({ ...valid, number: '43' }),
          create({ ...valid, number: '43' }),
        ])
      )
        .map((r) => r.status)
        .sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);
      expect(
        await e2e.prisma.orderProcedure.count({
          where: { order: { number: '00043' } },
        }),
      ).toBe(2);
    });

    it('technicians cannot create orders (403)', async () => {
      await e2e
        .asTech(api().post(ORDERS))
        .send({ ...valid, number: '44' })
        .expect(403);
    });
  });

  describe('authorization per procedure', () => {
    const decide = (
      orderId: string,
      procedureId: string,
      authorization: string,
    ) =>
      e2e
        .asAdmin(
          api().put(
            `${ORDERS}/${orderId}/procedures/${procedureId}/authorization`,
          ),
        )
        .send({ authorization });
    const fresh = async (number: string) => {
      const order = await e2e.prisma.order.create({
        data: {
          number,
          client: 'Cliente Autoriza',
          area: 'LAB',
          paymentStatus: 'PAID',
          procedures: {
            create: [
              { workType: 'Corona', pieces: 2 },
              { workType: 'Puente', pieces: 3 },
            ],
          },
        },
        include: { procedures: { orderBy: { workType: 'asc' } } },
      });
      return { order, bridge: order.procedures[1], crown: order.procedures[0] };
    };

    it('crown goes on, bridge waits for a quote; who and when are recorded', async () => {
      const { order, bridge, crown } = await fresh('00051');
      const res = await decide(order.id, bridge.id, 'PENDING_QUOTE').expect(
        200,
      );
      expect(res.body.pendingQuote).toBe(true);
      const states = Object.fromEntries(
        res.body.procedures.map((p: { id: string; authorization: string }) => [
          p.id,
          p.authorization,
        ]),
      );
      expect(states[bridge.id]).toBe('PENDING_QUOTE');
      expect(states[crown.id]).toBe('AUTHORIZED');
      const trail = await e2e.prisma.authorizationChange.findMany({
        where: { procedureId: bridge.id },
        include: { changedBy: true },
      });
      expect(trail).toHaveLength(1);
      expect(trail[0]).toMatchObject({
        fromStatus: 'AUTHORIZED',
        toStatus: 'PENDING_QUOTE',
      });
      expect(trail[0].changedBy?.email).toBe('admin@test.lab');
      expect(trail[0].changedAt).toBeInstanceOf(Date);
    });

    it('reject takes it out of the count, revert brings it back, and the payment status never moves', async () => {
      const { order, bridge } = await fresh('00052');
      expect(
        (await decide(order.id, bridge.id, 'REJECTED').expect(200)).body
          .countablePieces,
      ).toBe(2);
      const back = await decide(order.id, bridge.id, 'AUTHORIZED').expect(200);
      expect(back.body.countablePieces).toBe(5);
      expect(back.body.paymentStatus).toBe('PAID');
      expect(
        await e2e.prisma.authorizationChange.count({
          where: { procedureId: bridge.id },
        }),
      ).toBe(2);
    });

    it('refuses a no-op (422), an unknown order or procedure (404), a bad value (400) and technicians (403)', async () => {
      const { order, bridge } = await fresh('00053');
      expect(
        (await decide(order.id, bridge.id, 'AUTHORIZED').expect(422)).body.code,
      ).toBe('AUTHORIZATION_UNCHANGED');
      await decide(
        '123e4567-e89b-12d3-a456-426614174000',
        bridge.id,
        'REJECTED',
      ).expect(404);
      expect(
        (
          await decide(
            order.id,
            '123e4567-e89b-12d3-a456-426614174000',
            'REJECTED',
          ).expect(404)
        ).body.code,
      ).toBe('PROCEDURE_NOT_FOUND');
      await decide(order.id, bridge.id, 'MAYBE').expect(400);
      await e2e
        .asTech(
          api().put(
            `${ORDERS}/${order.id}/procedures/${bridge.id}/authorization`,
          ),
        )
        .send({ authorization: 'REJECTED' })
        .expect(403);
      expect(
        await e2e.prisma.authorizationChange.count({
          where: { procedureId: bridge.id },
        }),
      ).toBe(0);
    });

    it('concurrency: two different decisions on the same procedure — one wins, one trail row', async () => {
      const { order, bridge } = await fresh('00054');
      const statuses = (
        await Promise.all([
          decide(order.id, bridge.id, 'REJECTED'),
          decide(order.id, bridge.id, 'PENDING_QUOTE'),
        ])
      )
        .map((r) => r.status)
        .sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);
      expect(
        await e2e.prisma.authorizationChange.count({
          where: { procedureId: bridge.id },
        }),
      ).toBe(1);
    });
  });

  describe('area change', () => {
    const changeArea = (id: string, area: string) =>
      e2e.asAdmin(api().put(`${ORDERS}/${id}/area`)).send({ area });
    const fresh = (number: string) =>
      e2e.prisma.order.create({
        data: {
          number,
          client: 'Cliente Área',
          area: 'LAB',
          procedures: { create: [{ workType: 'Corona', pieces: 2 }] },
        },
      });

    it('moves the order to the clinic and records previous, new, who and when', async () => {
      const order = await fresh('00061');
      const res = await changeArea(order.id, 'CLINIC').expect(200);
      expect(res.body).toMatchObject({
        id: order.id,
        area: 'CLINIC',
        countablePieces: 2,
      });
      const trail = await e2e.prisma.areaChange.findMany({
        where: { orderId: order.id },
        include: { changedBy: true },
      });
      expect(trail).toHaveLength(1);
      expect(trail[0]).toMatchObject({ fromArea: 'LAB', toArea: 'CLINIC' });
      expect(trail[0].changedBy?.email).toBe('admin@test.lab');
      expect(trail[0].changedAt).toBeInstanceOf(Date);
      // los reportes y filtros cuentan por el área vigente
      expect(
        (
          await e2e
            .asAdmin(api().get(`${ORDERS}?number=00061&area=CLINIC`))
            .expect(200)
        ).body.total,
      ).toBe(1);
    });

    it('can go back, and every change is recorded', async () => {
      const order = await fresh('00062');
      await changeArea(order.id, 'CLINIC').expect(200);
      await changeArea(order.id, 'LAB').expect(200);
      expect(
        await e2e.prisma.areaChange.count({ where: { orderId: order.id } }),
      ).toBe(2);
    });

    it('refuses the same area (422), a bad value (400), an unknown order (404) and technicians (403)', async () => {
      const order = await fresh('00063');
      expect((await changeArea(order.id, 'LAB').expect(422)).body.code).toBe(
        'AREA_UNCHANGED',
      );
      await changeArea(order.id, 'MOON').expect(400);
      await changeArea('123e4567-e89b-12d3-a456-426614174000', 'CLINIC').expect(
        404,
      );
      await e2e
        .asTech(api().put(`${ORDERS}/${order.id}/area`))
        .send({ area: 'CLINIC' })
        .expect(403);
      expect(
        await e2e.prisma.areaChange.count({ where: { orderId: order.id } }),
      ).toBe(0);
    });

    it('concurrency: two simultaneous changes to the clinic — one wins, one trail row', async () => {
      const order = await fresh('00064');
      const statuses = (
        await Promise.all([
          changeArea(order.id, 'CLINIC'),
          changeArea(order.id, 'CLINIC'),
        ])
      )
        .map((r) => r.status)
        .sort((a, b) => a - b);
      expect(statuses[0]).toBe(200);
      expect([409, 422]).toContain(statuses[1]);
      expect(
        await e2e.prisma.areaChange.count({ where: { orderId: order.id } }),
      ).toBe(1);
    });
  });

  describe('order status: missing information and reopening', () => {
    const fresh = (number: string) =>
      e2e.prisma.order.create({
        data: {
          number,
          client: 'Cliente Estado',
          area: 'LAB',
          procedures: { create: [{ workType: 'Corona', pieces: 1 }] },
        },
      });
    const trail = (orderId: string) =>
      e2e.prisma.auditEntry.findMany({
        where: { entityId: orderId, action: { startsWith: 'ORDER_' } },
        orderBy: { occurredAt: 'asc' },
      });

    it('marks, updates and clears what is missing, each change in the audit trail', async () => {
      const order = await fresh('D071');
      const url = `${ORDERS}/${order.id}/missing-info`;
      const marked = await e2e
        .asAdmin(api().put(url))
        .send({ note: '  falta el STL   del 22 ' })
        .expect(200);
      expect(marked.body).toMatchObject({
        number: 'D071',
        missingInfo: 'falta el STL del 22',
        cancellation: null,
      });
      await e2e
        .asAdmin(api().put(url))
        .send({ note: 'falta el color' })
        .expect(200);
      expect(
        (await e2e.asAdmin(api().delete(url)).expect(200)).body.missingInfo,
      ).toBeNull();
      expect((await trail(order.id)).map((e) => [e.action, e.reason])).toEqual([
        ['ORDER_MISSING_INFO_MARKED', 'falta el STL del 22'],
        ['ORDER_MISSING_INFO_MARKED', 'falta el color'],
        ['ORDER_MISSING_INFO_CLEARED', null],
      ]);
    });

    it('refuses a short note and clearing nothing (422), technicians (403) and an unknown order (404)', async () => {
      const order = await fresh('D072');
      const url = `${ORDERS}/${order.id}/missing-info`;
      expect(
        (await e2e.asAdmin(api().put(url)).send({ note: 'x' }).expect(422)).body
          .code,
      ).toBe('STATUS_NOTE_INVALID');
      expect((await e2e.asAdmin(api().delete(url)).expect(422)).body.code).toBe(
        'MISSING_INFO_NOT_SET',
      );
      await e2e.asTech(api().put(url)).send({ note: 'falta algo' }).expect(403);
      await e2e
        .asAdmin(
          api().put(
            `${ORDERS}/123e4567-e89b-12d3-a456-426614174000/missing-info`,
          ),
        )
        .send({ note: 'falta algo' })
        .expect(404);
    });

    it('reopens a cancelled order with a reason; it keeps its number', async () => {
      const admin = await e2e.prisma.user.findFirstOrThrow({
        where: { email: 'admin@test.lab' },
      });
      const order = await e2e.prisma.order.create({
        data: {
          number: 'D073',
          client: 'Cliente Estado',
          area: 'LAB',
          cancelledAt: new Date('2026-12-22T15:00:00Z'),
          cancelReason: 'El doctor desistió',
          cancelledById: admin.id,
          procedures: { create: [{ workType: 'Corona', pieces: 1 }] },
        },
      });
      const shown = await e2e
        .asAdmin(api().get(`${ORDERS}/${order.id}`))
        .expect(200);
      expect(shown.body.cancellation).toEqual({
        at: '2026-12-22T15:00:00.000Z',
        reason: 'El doctor desistió',
      });
      expect(
        (
          await e2e
            .asAdmin(api().put(`${ORDERS}/${order.id}/missing-info`))
            .send({ note: 'falta el STL' })
            .expect(422)
        ).body.code,
      ).toBe('ORDER_CANCELLED');
      const reopened = await e2e
        .asAdmin(api().post(`${ORDERS}/${order.id}/reopen`))
        .send({ note: 'Fue un error' })
        .expect(200);
      expect(reopened.body).toMatchObject({
        number: 'D073',
        cancellation: null,
      });
      expect(
        (
          await e2e
            .asAdmin(api().post(`${ORDERS}/${order.id}/reopen`))
            .send({ note: 'Otra vez' })
            .expect(422)
        ).body.code,
      ).toBe('ORDER_NOT_CANCELLED');
      expect((await trail(order.id)).map((e) => e.action)).toEqual([
        'ORDER_REOPENED',
      ]);
    });
  });

  describe('due date', () => {
    it('Prime and Normal get their committed date from the business days after reception', async () => {
      // 2026-12-11 es viernes: Prime = lunes, Normal = miércoles.
      const make = (number: string, priority: 'NORMAL' | 'PRIME') =>
        e2e.prisma.order.create({
          data: {
            number,
            client: 'Cliente Fecha',
            area: 'LAB',
            priority,
            receivedAt: new Date('2026-12-11T15:00:00Z'),
            procedures: { create: [{ workType: 'Corona', pieces: 1 }] },
          },
        });
      const prime = await make('00071', 'PRIME');
      const normal = await make('00072', 'NORMAL');
      const due = async (id: string) =>
        (await e2e.asAdmin(api().get(`${ORDERS}/${id}`)).expect(200)).body
          .dueDate;
      expect(await due(prime.id)).toBe('2026-12-14');
      expect(await due(normal.id)).toBe('2026-12-16');
    });
  });
});
