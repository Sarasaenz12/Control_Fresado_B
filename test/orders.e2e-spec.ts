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
      'client',
      'countablePieces',
      'id',
      'number',
      'paymentStatus',
      'pendingQuote',
      'priority',
      'procedures',
      'receivedAt',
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
        paymentStatus: null,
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
});
