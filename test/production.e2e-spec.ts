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
  ) => {
    const req = api().put(
      `/api/production/orders/${orderId}/procedures/${procedureId}/state`,
    );
    return (asTech ? e2e.asTech(req) : e2e.asAdmin(req)).send({ state });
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
      'client',
      'orderId',
      'orderNumber',
      'pieces',
      'priority',
      'procedureId',
      'receivedAt',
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
});
