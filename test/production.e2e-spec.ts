import { keysOf, startE2eApp } from './helpers/e2e-app.js';

const BOARD = '/api/production/board';

describe('Production board (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  const api = () => e2e.api();
  let primeId: string;
  let normal: { id: string; procedures: { id: string; workType: string }[] };
  let quoteProcedure: string;

  const createOrder = async (
    number: string,
    priority: string,
    procedures: object[],
  ) =>
    (
      await e2e
        .asAdmin(api().post('/api/orders'))
        .send({
          number,
          client: 'Cliente Tablero',
          area: 'LAB',
          priority,
          procedures,
        })
        .expect(201)
    ).body;
  const move = (
    asTech: boolean,
    orderId: string,
    procedureId: string,
    state: string,
    reason?: string,
  ) => {
    const req = api().put(
      `/api/production/orders/${orderId}/procedures/${procedureId}/state`,
    );
    return (asTech ? e2e.asTech(req) : e2e.asAdmin(req)).send(
      reason === undefined ? { state } : { state, reason },
    );
  };
  const board = async (asTech = true) =>
    (
      await (
        asTech ? e2e.asTech(api().get(BOARD)) : e2e.asAdmin(api().get(BOARD))
      ).expect(200)
    ).body;

  beforeAll(async () => {
    e2e = await startE2eApp();
    normal = await createOrder('00050', 'NORMAL', [
      { workType: 'Corona', pieces: 2 },
      { workType: 'Apoyo', pieces: 1 },
      { workType: 'Carilla', pieces: 1 },
    ]);
    primeId = (
      await createOrder('00051', 'PRIME', [{ workType: 'Puente', pieces: 3 }])
    ).id;
    quoteProcedure = normal.procedures.find((p) => p.workType === 'Apoyo')!.id;
    await e2e
      .asAdmin(
        api().put(
          `/api/orders/${normal.id}/procedures/${quoteProcedure}/authorization`,
        ),
      )
      .send({ authorization: 'PENDING_QUOTE' })
      .expect(200);
    const rejected = normal.procedures.find(
      (p) => p.workType === 'Carilla',
    )!.id;
    await e2e
      .asAdmin(
        api().put(
          `/api/orders/${normal.id}/procedures/${rejected}/authorization`,
        ),
      )
      .send({ authorization: 'REJECTED' })
      .expect(200);
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and open to both Camila and Edgar', async () => {
    await api().get(BOARD).expect(401);
    await board(true);
    await board(false);
  });

  it('groups by state, Prime first; shows pending quote as blocked and hides the rejected one', async () => {
    const b = await board();
    expect(Object.keys(b)).toEqual([
      'RECEIVED',
      'IN_PRODUCTION',
      'READY',
      'DELIVERED',
    ]);
    expect(
      b.RECEIVED.map(
        (c: { orderNumber: string; workType: string }) =>
          `${c.orderNumber} ${c.workType}`,
      ),
    ).toEqual(['00051 Puente', '00050 Apoyo', '00050 Corona']);
    expect(
      b.RECEIVED.find((c: { workType: string }) => c.workType === 'Apoyo'),
    ).toMatchObject({ blocked: true, authorization: 'PENDING_QUOTE' });
    expect(keysOf(b.RECEIVED[0])).toEqual([
      'area',
      'authorization',
      'blocked',
      'changed',
      'client',
      'color',
      'dueDate',
      'missingInfo',
      'orderId',
      'orderNumber',
      'pieces',
      'priority',
      'procedureId',
      'receivedAt',
      'technician',
      'teeth',
      'workType',
    ]);
    expect(JSON.stringify(b)).not.toContain('Carilla');
  });

  it('Edgar and Camila move a procedure forward and back; the board follows', async () => {
    const corona = normal.procedures.find((p) => p.workType === 'Corona')!.id;
    expect(
      (await move(true, normal.id, corona, 'IN_PRODUCTION').expect(200)).body,
    ).toEqual({ procedureId: corona, state: 'IN_PRODUCTION' });
    expect(
      (await board()).IN_PRODUCTION.map(
        (c: { workType: string }) => c.workType,
      ),
    ).toEqual(['Corona']);
    await move(false, normal.id, corona, 'READY').expect(200);
    await move(true, normal.id, corona, 'RECEIVED').expect(200);
    expect(
      (await board()).RECEIVED.map((c: { workType: string }) => c.workType),
    ).toContain('Corona');
    expect(await e2e.prisma.procedureProduction.count()).toBe(1); // una fila por procedimiento, se actualiza
  });

  it('a pending-quote procedure does not move; the rest of its order does', async () => {
    expect(
      (await move(true, normal.id, quoteProcedure, 'IN_PRODUCTION').expect(422))
        .body.code,
    ).toBe('PROCEDURE_NOT_AUTHORIZED');
    const puente = (
      await e2e.prisma.orderProcedure.findFirstOrThrow({
        where: { orderId: primeId },
      })
    ).id;
    await move(true, primeId, puente, 'IN_PRODUCTION').expect(200);
  });

  it('refuses the same state, a bad state, and unknown order or procedure', async () => {
    const puente = (
      await e2e.prisma.orderProcedure.findFirstOrThrow({
        where: { orderId: primeId },
      })
    ).id;
    expect(
      (await move(true, primeId, puente, 'IN_PRODUCTION').expect(422)).body
        .code,
    ).toBe('STATE_UNCHANGED');
    await move(true, primeId, puente, 'COCINANDO').expect(400);
    const unknown = '123e4567-e89b-12d3-a456-426614174000';
    expect(
      (await move(true, unknown, puente, 'READY').expect(404)).body.code,
    ).toBe('ORDER_NOT_FOUND');
    expect(
      (await move(true, primeId, unknown, 'READY').expect(404)).body.code,
    ).toBe('PROCEDURE_NOT_FOUND');
  });

  describe('Entregada es final para Edgar; solo Camila la reabre, con motivo; todo queda en el historial', () => {
    let procedureId: string;
    let orderId: string;
    beforeAll(async () => {
      const created = await createOrder('00052', 'NORMAL', [
        { workType: 'Corona', pieces: 1 },
      ]);
      orderId = created.id;
      procedureId = created.procedures[0].id;
    });
    const history = () =>
      e2e.prisma.productionChange.findMany({
        where: { procedureId },
        orderBy: { changedAt: 'asc' },
        include: { changedBy: true },
      });

    it('Edgar delivers only from Ready', async () => {
      expect(
        (await move(true, orderId, procedureId, 'DELIVERED').expect(422)).body
          .code,
      ).toBe('DELIVERY_REQUIRES_READY');
      await move(true, orderId, procedureId, 'READY').expect(200);
      await move(
        true,
        orderId,
        procedureId,
        'IN_PRODUCTION',
        'Falta repasar el borde',
      ).expect(200); // retroceso
      await move(true, orderId, procedureId, 'READY').expect(200);
      await move(true, orderId, procedureId, 'DELIVERED').expect(200);
    });

    it('Edgar cannot reopen a delivered one (403), with or without a reason', async () => {
      expect(
        (await move(true, orderId, procedureId, 'READY').expect(403)).body.code,
      ).toBe('DELIVERED_REOPEN_ADMIN_ONLY');
      await move(true, orderId, procedureId, 'READY', 'Me equivoqué').expect(
        403,
      );
      expect(
        (
          await e2e.prisma.procedureProduction.findUniqueOrThrow({
            where: { procedureId },
          })
        ).state,
      ).toBe('DELIVERED');
    });

    it('Camila reopens it with a reason; without one it is refused (422)', async () => {
      expect(
        (await move(false, orderId, procedureId, 'READY').expect(422)).body
          .code,
      ).toBe('REOPEN_REASON_REQUIRED');
      expect(
        (await move(false, orderId, procedureId, 'READY', 'ab').expect(422))
          .body.code,
      ).toBe('MOVE_REASON_INVALID');
      await move(
        false,
        orderId,
        procedureId,
        'READY',
        'Vuelve a ajuste de color',
      ).expect(200);
    });

    it('every change is in the history, with who, from → to and the reason; refused moves leave nothing', async () => {
      const rows = await history();
      expect(
        rows.map(
          (r) =>
            `${r.fromState}>${r.toState}:${r.changedBy.email}:${r.reason ?? ''}`,
        ),
      ).toEqual([
        'RECEIVED>READY:tech@test.lab:',
        'READY>IN_PRODUCTION:tech@test.lab:Falta repasar el borde',
        'IN_PRODUCTION>READY:tech@test.lab:',
        'READY>DELIVERED:tech@test.lab:',
        'DELIVERED>READY:admin@test.lab:Vuelve a ajuste de color',
      ]);
    });

    it('moving does not touch the payment or the verified milling', async () => {
      const order = await e2e.prisma.order.findUniqueOrThrow({
        where: { id: orderId },
      });
      expect(order.paymentStatus).toBeNull();
      expect(await e2e.prisma.verification.count({ where: { orderId } })).toBe(
        0,
      );
    });
  });

  describe('daily history', () => {
    const HISTORY = '/api/production/history';
    const today = () =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(
        new Date(),
      );

    it('is only for Camila: Edgar (403) and anonymous (401) are refused', async () => {
      await api().get(`${HISTORY}?date=${today()}`).expect(401);
      expect(
        (await e2e.asTech(api().get(`${HISTORY}?date=${today()}`)).expect(403))
          .body.code,
      ).toBe('FORBIDDEN');
    });

    it("lists the day's changes with order, who, from → to and reason, plus how much reached each state", async () => {
      const res = await e2e
        .asAdmin(api().get(`${HISTORY}?date=${today()}`))
        .expect(200);
      expect(res.body.date).toBe(today());
      const mine = res.body.changes.filter(
        (c: { orderNumber: string }) => c.orderNumber === '00052',
      );
      expect(
        mine.map(
          (c: { from: string; to: string; changedByName: string | null }) =>
            `${c.from}>${c.to}`,
        ),
      ).toEqual([
        'RECEIVED>READY',
        'READY>IN_PRODUCTION',
        'IN_PRODUCTION>READY',
        'READY>DELIVERED',
        'DELIVERED>READY',
      ]);
      expect(mine[1]).toMatchObject({
        workType: 'Corona',
        pieces: 1,
        reason: 'Falta repasar el borde',
      });
      expect(mine[4]).toMatchObject({ reason: 'Vuelve a ajuste de color' });
      expect(res.body.byState.READY.changes).toBeGreaterThanOrEqual(3);
      expect(res.body.reopened).toBeGreaterThanOrEqual(1);
      expect(keysOf(res.body)).toEqual([
        'byState',
        'changes',
        'date',
        'reopened',
        'userId',
      ]);
    });

    it('filters by user', async () => {
      const edgar = (
        await e2e.prisma.user.findUniqueOrThrow({
          where: { email: 'tech@test.lab' },
        })
      ).id;
      const res = await e2e
        .asAdmin(api().get(`${HISTORY}?date=${today()}&userId=${edgar}`))
        .expect(200);
      expect(res.body.userId).toBe(edgar);
      expect(res.body.changes.length).toBeGreaterThan(0);
      expect(
        res.body.changes.every(
          (c: { changedById: string }) => c.changedById === edgar,
        ),
      ).toBe(true);
      expect(res.body.reopened).toBe(0); // la reapertura fue de Camila
    });

    it('another day is empty; a bad date or user id is refused', async () => {
      expect(
        (await e2e.asAdmin(api().get(`${HISTORY}?date=2020-01-01`)).expect(200))
          .body.changes,
      ).toEqual([]);
      expect(
        (await e2e.asAdmin(api().get(`${HISTORY}?date=2026-02-30`)).expect(422))
          .body.code,
      ).toBe('HISTORY_DATE_INVALID');
      await e2e.asAdmin(api().get(HISTORY)).expect(400);
      await e2e
        .asAdmin(api().get(`${HISTORY}?date=${today()}&userId=no`))
        .expect(400);
    });
  });

  it('concurrency: two simultaneous identical moves — exactly one is applied, the other is refused', async () => {
    const puente = (
      await e2e.prisma.orderProcedure.findFirstOrThrow({
        where: { orderId: primeId },
      })
    ).id;
    const statuses = (
      await Promise.all([
        move(true, primeId, puente, 'READY'),
        move(false, primeId, puente, 'READY'),
      ])
    ).map((r) => r.status);
    expect(statuses.filter((code) => code === 200)).toHaveLength(1);
    // la perdedora lee el estado viejo (409, el candado de la base) o ya el nuevo (422, sin cambio)
    expect(statuses.find((code) => code !== 200)).toBeGreaterThanOrEqual(409);
    expect(
      (
        await e2e.prisma.procedureProduction.findUniqueOrThrow({
          where: { procedureId: puente },
        })
      ).state,
    ).toBe('READY');
  });

  // Al final: estas órdenes no deben alterar las columnas que esperan las pruebas anteriores.
  describe('order status on the board: missing information and cancellation', () => {
    const cancel = (orderId: string, reason: string, asTech = false) => {
      const req = api().post(`/api/production/orders/${orderId}/cancel`);
      return (asTech ? e2e.asTech(req) : e2e.asAdmin(req)).send({ reason });
    };
    const numbersOnBoard = async () =>
      Object.values(await board())
        .flat()
        .map((c) => (c as { orderNumber: string }).orderNumber);

    it('a card shows what its order is missing and still moves', async () => {
      const order = await createOrder('00081', 'NORMAL', [
        { workType: 'Corona', pieces: 1 },
      ]);
      await e2e
        .asAdmin(api().put(`/api/orders/${order.id}/missing-info`))
        .send({ note: 'falta el STL del 22' })
        .expect(200);
      const card = (await board()).RECEIVED.find(
        (c: { orderNumber: string }) => c.orderNumber === '00081',
      );
      expect(card.missingInfo).toBe('falta el STL del 22');
      await move(
        true,
        order.id,
        order.procedures[0].id,
        'IN_PRODUCTION',
      ).expect(200);
    });

    it('Camila cancels: the cards leave the board, do not move, and come back where they were when reopened', async () => {
      const order = await createOrder('00082', 'NORMAL', [
        { workType: 'Corona', pieces: 1 },
      ]);
      const crown = order.procedures[0].id;
      await move(true, order.id, crown, 'IN_PRODUCTION').expect(200);
      await cancel(order.id, 'El doctor desistió').expect(204);
      expect(await numbersOnBoard()).not.toContain('00082');
      expect(
        (await move(false, order.id, crown, 'READY').expect(422)).body.code,
      ).toBe('ORDER_CANCELLED');
      expect(
        (await e2e.asAdmin(api().get(`/api/orders/${order.id}`)).expect(200))
          .body.cancellation,
      ).toMatchObject({ reason: 'El doctor desistió' });
      await e2e
        .asAdmin(api().post(`/api/orders/${order.id}/reopen`))
        .send({ note: 'Fue un error' })
        .expect(200);
      expect(
        (await board()).IN_PRODUCTION.map(
          (c: { orderNumber: string }) => c.orderNumber,
        ),
      ).toContain('00082');
    });

    it('refuses an order with something delivered, a short reason, technicians and an unknown order', async () => {
      const order = await createOrder('00083', 'NORMAL', [
        { workType: 'Corona', pieces: 1 },
        { workType: 'Puente', pieces: 3 },
      ]);
      const crown = order.procedures.find(
        (p: { workType: string }) => p.workType === 'Corona',
      ).id;
      for (const state of ['IN_PRODUCTION', 'READY', 'DELIVERED']) {
        await move(true, order.id, crown, state).expect(200);
      }
      expect(
        (await cancel(order.id, 'El doctor desistió').expect(422)).body.code,
      ).toBe('ORDER_HAS_DELIVERIES');
      const other = await createOrder('00084', 'NORMAL', [
        { workType: 'Corona', pieces: 1 },
      ]);
      expect((await cancel(other.id, 'x').expect(422)).body.code).toBe(
        'STATUS_NOTE_INVALID',
      );
      await cancel(other.id, 'El doctor desistió', true).expect(403);
      await cancel('123e4567-e89b-12d3-a456-426614174000', 'Motivo').expect(
        404,
      );
      expect(
        (await e2e.asAdmin(api().get(`/api/orders/${other.id}`)).expect(200))
          .body.cancellation,
      ).toBeNull();
    });
  });
});
