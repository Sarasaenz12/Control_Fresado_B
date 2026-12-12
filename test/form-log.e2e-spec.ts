import { FormLogWriter } from '../src/modules/form-log/application/ports.js';
import { InMemoryFormLogWriter } from '../src/modules/form-log/application/testing/in-memory-form-log.js';
import { startE2eApp } from './helpers/e2e-app.js';

const CATALOGS = '/api/inventory/catalogs';
const DISCS = '/api/discs';

describe('Salida a la hoja «Control de discos» (e2e)', () => {
  const writer = new InMemoryFormLogWriter();
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let discId: string;
  let order: { id: string; procedures: { id: string; workType: string }[] };
  /** Los procedimientos no vienen en el orden en que se crearon: se buscan por nombre. */
  const procedureOf = (workType: string) =>
    order.procedures.find((p) => p.workType === workType)!.id;

  const api = () => e2e.api();
  const add = async (kind: string, name: string) =>
    (
      await e2e
        .asAdmin(api().post(`${CATALOGS}/${kind}`))
        .send({ name })
        .expect(201)
    ).body.id as string;
  const verify = (pieces: number, workType = 'Corona Zirconio') =>
    e2e
      .asAdmin(
        api().post(
          `/api/orders/${order.id}/procedures/${procedureOf(workType)}/verifications`,
        ),
      )
      .send({ discId, pieces });
  const run = () => e2e.asAdmin(api().post('/api/form-log/run'));

  beforeAll(async () => {
    e2e = await startE2eApp([], (b) =>
      b.overrideProvider(FormLogWriter).useValue(writer),
    );
    const edgar = (
      await e2e.prisma.user.findUniqueOrThrow({
        where: { email: 'tech@test.lab' },
      })
    ).id;
    const reference = (
      await e2e
        .asAdmin(api().post('/api/inventory/references'))
        .send({
          materialId: await add('materials', 'Zirconio'),
          brandId: await add('brands', 'Aidite'),
          discTypeId: await add('disc-types', 'Multicapa'),
          colorId: await add('colors', 'A2'),
          diameter: 98,
          height: 18,
        })
        .expect(201)
    ).body.id as string;
    await e2e
      .asAdmin(api().post('/api/inventory/intakes'))
      .send({
        supplier: 'Dental Mayor',
        invoiceNumber: 'F-1',
        date: '2026-12-10',
        items: [{ referenceId: reference, quantity: 1 }],
      })
      .expect(201);
    discId = (
      await e2e.asAdmin(api().get(`${DISCS}?unnumbered=true`)).expect(200)
    ).body[0].id;
    await e2e
      .asAdmin(api().put(`${DISCS}/${discId}/number`))
      .send({ series: 'NUMERIC', sequence: 228 })
      .expect(200);
    await e2e
      .asAdmin(api().post(`${DISCS}/${discId}/delivery`))
      .send({ recipientId: edgar })
      .expect(201);
    order = (
      await e2e
        .asAdmin(api().post('/api/orders'))
        .send({
          number: '00060',
          client: 'Dra. Demo',
          area: 'CLINIC',
          procedures: [
            {
              workType: 'Corona Zirconio',
              pieces: 5,
              teeth: '22,23',
              color: 'VITA B3',
            },
            { workType: 'Apoyo', pieces: 1 },
          ],
        })
        .expect(201)
    ).body;
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and technicians (403)', async () => {
    for (const [method, url] of [
      ['post', '/api/form-log/run'],
      ['get', '/api/form-log/status'],
    ] as const) {
      await api()[method](url).expect(401);
      await e2e.asTech(api()[method](url)).expect(403);
    }
  });

  it('writes the verified milling as a form row: disc, order, client, work, area, brand, color, teeth, type, height', async () => {
    const verification = (await verify(2).expect(201)).body;
    expect((await run().expect(201)).body).toEqual({
      enqueued: 1,
      sent: 1,
      failed: 0,
      unresolved: 0,
    });
    const cells = writer.sheet.get(`VERIFICATION:${verification.id}`)!;
    expect(cells).toHaveLength(18);
    expect(cells.slice(2, 14)).toEqual([
      '#228',
      '00060',
      'Dra. Demo',
      '2',
      '',
      'Corona Zirconio',
      'Clínica',
      'Aidite',
      'VITA B3',
      '22,23',
      'Multicapa',
      '18',
    ]);
    expect(cells.slice(14)).toEqual(['', '', '', '']);
  });

  it('is idempotent: running again duplicates nothing', async () => {
    expect((await run().expect(201)).body).toEqual({
      enqueued: 0,
      sent: 0,
      failed: 0,
      unresolved: 0,
    });
    expect(writer.sheet.size).toBe(1);
    expect(await e2e.prisma.formLogExport.count()).toBe(1);
  });

  it('a Google failure never blocks the app: the verification is saved and the row waits, then completes alone', async () => {
    writer.failing = true;
    await verify(1, 'Apoyo').expect(201); // la operación sigue funcionando aunque Google esté caído
    expect((await run().expect(201)).body).toEqual({
      enqueued: 1,
      sent: 0,
      failed: 1,
      unresolved: 0,
    });
    const status = (
      await e2e.asAdmin(api().get('/api/form-log/status')).expect(200)
    ).body;
    expect(status).toMatchObject({
      pending: 1,
      sent: 1,
      lastError: 'SHEET_UNAVAILABLE',
    });

    writer.failing = false;
    expect((await run().expect(201)).body).toMatchObject({ sent: 0 }); // todavía no toca reintentar
    await e2e.prisma.formLogExport.updateMany({
      where: { sentAt: null },
      data: { nextAttemptAt: new Date(0) },
    });
    expect((await run().expect(201)).body).toEqual({
      enqueued: 0,
      sent: 1,
      failed: 0,
      unresolved: 0,
    });
    expect(writer.sheet.size).toBe(2);
    expect(
      (await e2e.asAdmin(api().get('/api/form-log/status')).expect(200)).body,
    ).toMatchObject({ pending: 0, sent: 2, lastError: null });
  });

  it('a reprocess is a row of its own, marked in the observations', async () => {
    const original = await e2e.prisma.verification.findFirstOrThrow({
      where: { procedureId: procedureOf('Corona Zirconio') },
    });
    const reprocess = (
      await e2e
        .asAdmin(
          api().post(
            `/api/orders/${order.id}/procedures/${procedureOf('Corona Zirconio')}/reprocesses`,
          ),
        )
        .send({
          originalVerificationId: original.id,
          discId,
          pieces: 1,
          reason: 'Fractura en el fresado',
        })
        .expect(201)
    ).body;
    await run().expect(201);
    expect(writer.sheet.get(`REPROCESS:${reprocess.id}`)?.[6]).toBe(
      'Reproceso: Fractura en el fresado',
    );
  });
});
