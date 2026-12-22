import { startE2eApp } from './helpers/e2e-app.js';

const STAGES = '/api/order-stages';

describe('Order stages (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let discId: string;
  let order: { id: string; procedures: { id: string; workType: string }[] };
  const api = () => e2e.api();

  const numbers = async (stage: string, query: object = {}) =>
    (
      await e2e
        .asAdmin(api().get(`${STAGES}/${stage}/orders`))
        .query(query)
        .expect(200)
    ).body.items.map((o: { number: string }) => o.number);
  const boardOrders = async () => {
    const { body } = await e2e
      .asTech(api().get('/api/production/board'))
      .expect(200);
    return (Object.values(body) as { orderNumber: string }[][])
      .flat()
      .map((c) => c.orderNumber);
  };
  const move = (procedureId: string, state: string, reason?: string) =>
    e2e
      .asAdmin(
        api().put(
          `/api/production/orders/${order.id}/procedures/${procedureId}/state`,
        ),
      )
      .send({ state, reason })
      .expect(200);
  const verify = (procedureId: string, pieces: number) =>
    e2e
      .asAdmin(
        api().post(
          `/api/orders/${order.id}/procedures/${procedureId}/verifications`,
        ),
      )
      .send({ discId, pieces })
      .expect(201);

  beforeAll(async () => {
    e2e = await startE2eApp();
    const { prisma } = e2e;
    const item = (kind: 'MATERIAL' | 'BRAND' | 'DISC_TYPE' | 'COLOR') =>
      prisma.catalogItem
        .create({ data: { kind, name: kind, key: kind.toLowerCase() } })
        .then((c) => c.id);
    const reference = await prisma.discReference.create({
      data: {
        materialId: await item('MATERIAL'),
        brandId: await item('BRAND'),
        discTypeId: await item('DISC_TYPE'),
        colorId: await item('COLOR'),
        diameter: 98,
        height: 18,
      },
    });
    await e2e
      .asAdmin(api().post('/api/inventory/intakes'))
      .send({
        supplier: 'Proveedor Demo',
        invoiceNumber: 'E-1',
        date: '2026-12-10',
        items: [{ referenceId: reference.id, quantity: 1 }],
      })
      .expect(201);
    discId = (await prisma.disc.findFirstOrThrow()).id;
    await e2e
      .asAdmin(api().put(`/api/discs/${discId}/number`))
      .send({ series: 'NUMERIC', sequence: 1 })
      .expect(200);
    const tech = await prisma.user.findUniqueOrThrow({
      where: { email: 'tech@test.lab' },
    });
    await e2e
      .asAdmin(api().post(`/api/discs/${discId}/delivery`))
      .send({ recipientId: tech.id })
      .expect(201);
    order = (
      await e2e
        .asAdmin(api().post('/api/orders'))
        .send({
          number: '1',
          client: 'Cliente Demo',
          area: 'LAB',
          procedures: [
            { workType: 'Corona', pieces: 2 },
            { workType: 'Carilla', pieces: 1 },
          ],
        })
        .expect(201)
    ).body;
  });
  afterAll(() => e2e.close());

  it('is only for Camila', async () => {
    await api().get(STAGES).expect(401);
    await e2e.asTech(api().get(STAGES)).expect(403);
    await e2e.asTech(api().get(`${STAGES}/REVIEW/orders`)).expect(403);
    await e2e.asAdmin(api().get(`${STAGES}/OTHER/orders`)).expect(400);
  });

  it('follows an order: pending → review when all is delivered → history when every piece has a disc', async () => {
    const [crown, veneer] = ['Corona', 'Carilla'].map(
      (w) => order.procedures.find((p) => p.workType === w)!.id,
    ) as [string, string];
    expect(await numbers('PENDING')).toEqual(['00001']);

    await move(crown, 'DELIVERED');
    expect(await numbers('PENDING')).toEqual(['00001']);
    expect(await boardOrders()).toEqual(['00001', '00001']);

    await move(veneer, 'DELIVERED');
    expect(await numbers('PENDING')).toEqual([]);
    expect(await numbers('REVIEW')).toEqual(['00001']);
    expect(await numbers('REVIEW', { client: 'nadie' })).toEqual([]);
    expect(await boardOrders()).toEqual([]);
    const counts = await e2e.asAdmin(api().get(STAGES)).expect(200);
    expect(counts.body).toEqual({ PENDING: 0, REVIEW: 1 });

    await verify(crown, 2);
    expect(await numbers('REVIEW')).toEqual(['00001']);
    await verify(veneer, 1);
    expect(await numbers('REVIEW')).toEqual([]);
    const detail = await e2e
      .asAdmin(api().get(`${STAGES}/orders/${order.id}`))
      .expect(200);
    expect(detail.body.stage).toBe('CLOSED');

    // El historial es la lista general: sigue ahí.
    const all = await e2e.asAdmin(api().get('/api/orders')).expect(200);
    expect(all.body.total).toBe(1);

    // Camila devuelve un trabajo a producción: la orden vuelve al tablero y a pendientes.
    await move(veneer, 'READY', 'Se entregó por error');
    expect(await numbers('PENDING')).toEqual(['00001']);
    expect(await boardOrders()).toEqual(['00001', '00001']);
  });
});
