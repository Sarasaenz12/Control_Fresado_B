import { OrderSheetReader } from '../src/modules/orders/application/order-sheet-reader.js';
import { startE2eApp } from './helpers/e2e-app.js';

const SYNC = '/api/orders/sync';
const HEADER = [
  'N° orden',
  'Fecha',
  'Prioridad',
  'Estado de pago',
  'Nombre del doctor / responsable',
  'Detalle de la orden',
];
const DETAIL =
  '2 x Carilla Resina Fresada (T1 · Resina Fresada · dientes 11-22) — $ 360.000';

/** Hoja falsa: las pruebas nunca hablan con Google ni usan datos reales. */
let table: string[][] = [];
const fakeReader = { read: () => Promise.resolve(table) };

describe('Orders sync (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;

  beforeAll(async () => {
    e2e = await startE2eApp([], (b) =>
      b.overrideProvider(OrderSheetReader).useValue(fakeReader),
    );
  });
  afterAll(() => e2e.close());

  const run = () => e2e.asAdmin(e2e.api().post(SYNC));

  it('is closed to anonymous (401) and technicians (403)', async () => {
    await e2e.api().post(SYNC).expect(401);
    await e2e.asTech(e2e.api().post(SYNC)).expect(403);
  });

  it('creates the new orders from the sheet, as laboratory, and a rerun duplicates nothing', async () => {
    table = [
      HEADER,
      ['00005', '13/11/2026 16:09', 'Normal', 'Pendiente', 'Dra. Demo', DETAIL],
      ['00006', '14/11/2026 10:00', '⚡ PRIME', 'Pagada', 'Dr. Prueba', DETAIL],
      ['00001', '31/10/2026 10:00', 'Normal', 'Pendiente', 'Antigua', DETAIL], // antes de la fecha de corte
      [
        '00007',
        '14/11/2026 10:00',
        'Normal',
        'Pendiente',
        'Dr. Raro',
        'sin formato',
      ],
    ];
    const first = (await run().expect(200)).body;
    expect(first).toMatchObject({
      created: 2,
      updated: 0,
      unchanged: 0,
      beforeCutoff: 1,
    });
    expect(first.skipped).toEqual([
      { number: '00007', reason: 'DETAIL_UNREADABLE' },
    ]);

    const stored = await e2e.prisma.order.findUniqueOrThrow({
      where: { number: '00006' },
      include: { procedures: true },
    });
    expect(stored).toMatchObject({
      area: 'LAB',
      priority: 'PRIME',
      paymentStatus: 'PAID',
      client: 'Dr. Prueba',
    });
    expect(stored.receivedAt.toISOString()).toBe('2026-11-14T15:00:00.000Z'); // 10:00 en Bogotá
    expect(stored.procedures).toMatchObject([
      {
        workType: 'Carilla Resina Fresada',
        pieces: 2,
        authorization: 'AUTHORIZED',
      },
    ]);
    expect(
      await e2e.prisma.order.findUnique({ where: { number: '00001' } }),
    ).toBeNull();

    const second = (await run().expect(200)).body;
    expect(second).toMatchObject({ created: 0, updated: 0, unchanged: 2 });
    expect(await e2e.prisma.order.count()).toBe(2);
  });

  it('a resent order updates only its payment status', async () => {
    const order = await e2e.prisma.order.findUniqueOrThrow({
      where: { number: '00005' },
    });
    await e2e.prisma.order.update({
      where: { id: order.id },
      data: { area: 'CLINIC' },
    }); // Camila lo cambió
    table = [
      HEADER,
      [
        '00005',
        '13/11/2026 16:09',
        'Normal',
        'Pago parcial',
        'Dra. Demo',
        DETAIL,
      ],
    ];
    expect((await run().expect(200)).body).toMatchObject({
      created: 0,
      updated: 1,
    });
    expect(
      await e2e.prisma.order.findUniqueOrThrow({ where: { number: '00005' } }),
    ).toMatchObject({
      paymentStatus: 'PARTIAL',
      area: 'CLINIC',
    });
  });

  it('answers 422 with the missing columns when the sheet changed shape', async () => {
    table = [['N° orden', 'Prioridad']];
    const res = await run().expect(422);
    expect(res.body.code).toBe('SHEET_HEADERS_MISSING');
  });
});
