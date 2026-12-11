import { keysOf, startE2eApp } from './helpers/e2e-app.js';

const CATALOGS = '/api/inventory/catalogs';
const DISCS = '/api/discs';

describe('Milling verification (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let edgar: string;
  let delivered: { lab: string; clinic: string };
  let unsent: string;
  let order: { id: string; procedures: { id: string; workType: string }[] };
  let clinicOrderId: string;

  const api = () => e2e.api();
  const verify = (orderId: string, procedureId: string, body: object) =>
    e2e
      .asAdmin(
        api().post(
          `/api/orders/${orderId}/procedures/${procedureId}/verifications`,
        ),
      )
      .send(body);
  const procedureId = (workType: string) =>
    order.procedures.find((p) => p.workType === workType)!.id;
  const addCatalog = async (kind: string, name: string) =>
    (
      await e2e
        .asAdmin(api().post(`${CATALOGS}/${kind}`))
        .send({ name })
        .expect(201)
    ).body.id as string;
  const createOrder = async (
    number: string,
    area: string,
    procedures: object[],
  ) =>
    (
      await e2e
        .asAdmin(api().post('/api/orders'))
        .send({ number, client: 'Cliente Verif', area, procedures })
        .expect(201)
    ).body;

  beforeAll(async () => {
    e2e = await startE2eApp();
    edgar = (
      await e2e.prisma.user.findUniqueOrThrow({
        where: { email: 'tech@test.lab' },
      })
    ).id;
    const reference = (
      await e2e
        .asAdmin(api().post('/api/inventory/references'))
        .send({
          materialId: await addCatalog('materials', 'Zirconio'),
          brandId: await addCatalog('brands', 'Aidite'),
          discTypeId: await addCatalog('disc-types', 'Multicapa'),
          colorId: await addCatalog('colors', 'A2'),
          diameter: 98,
          height: 18,
        })
        .expect(201)
    ).body.id as string;
    await e2e
      .asAdmin(api().post('/api/inventory/intakes'))
      .send({
        supplier: 'Dental Mayor',
        invoiceNumber: 'V-1',
        date: '2026-12-10',
        items: [{ referenceId: reference, quantity: 3 }],
      })
      .expect(201);
    const ids: string[] = (
      await e2e.asAdmin(api().get(`${DISCS}?unnumbered=true`)).expect(200)
    ).body.map((d: { id: string }) => d.id);
    await e2e
      .asAdmin(api().put(`${DISCS}/${ids[0]}/number`))
      .send({ series: 'NUMERIC', sequence: 228 })
      .expect(200);
    await e2e
      .asAdmin(api().put(`${DISCS}/${ids[1]}/number`))
      .send({ series: 'J', sequence: 1 })
      .expect(200);
    for (const id of ids.slice(0, 2)) {
      await e2e
        .asAdmin(api().post(`${DISCS}/${id}/delivery`))
        .send({ recipientId: edgar })
        .expect(201);
    }
    delivered = { lab: ids[0], clinic: ids[1] };
    unsent = ids[2];

    order = await createOrder('00040', 'LAB', [
      { workType: 'Corona', pieces: 3 },
      { workType: 'Apoyo', pieces: 1 },
      { workType: 'Carilla', pieces: 1 },
    ]);
    clinicOrderId = (
      await createOrder('00041', 'CLINIC', [{ workType: 'Puente', pieces: 3 }])
    ).id;
    await e2e
      .asAdmin(
        api().put(
          `/api/orders/${order.id}/procedures/${procedureId('Apoyo')}/authorization`,
        ),
      )
      .send({ authorization: 'PENDING_QUOTE' })
      .expect(200);
    await e2e
      .asAdmin(
        api().put(
          `/api/orders/${order.id}/procedures/${procedureId('Carilla')}/authorization`,
        ),
      )
      .send({ authorization: 'REJECTED' })
      .expect(200);
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and technicians (403)', async () => {
    const url = `/api/orders/${order.id}/verifications`;
    await api().get(url).expect(401);
    await e2e.asTech(api().get(url)).expect(403);
    await e2e
      .asTech(
        api().post(
          `/api/orders/${order.id}/procedures/${procedureId('Corona')}/verifications`,
        ),
      )
      .send({})
      .expect(403);
  });

  it('confirms the valid pieces with a disc by its internal id; areas match so no warning', async () => {
    const res = await verify(order.id, procedureId('Corona'), {
      discId: delivered.lab,
      pieces: 3,
    }).expect(201);
    expect(res.body).toMatchObject({
      orderId: order.id,
      procedureId: procedureId('Corona'),
      discId: delivered.lab,
      pieces: 3,
      discArea: 'LAB',
      orderArea: 'LAB',
      areaWarning: false,
    });
    expect(keysOf(res.body)).toEqual([
      'areaWarning',
      'discArea',
      'discId',
      'id',
      'orderArea',
      'orderId',
      'pieces',
      'procedureId',
      'verifiedAt',
      'verifiedById',
    ]);
    const list = await e2e
      .asAdmin(api().get(`/api/orders/${order.id}/verifications`))
      .expect(200);
    expect(list.body).toHaveLength(1);
  });

  it('warns without blocking when the disc was for the other area, and the warning is stored with both areas', async () => {
    const res = await verify(order.id, procedureId('Corona'), {
      discId: delivered.clinic,
      pieces: 1,
    }).expect(201);
    expect(res.body).toMatchObject({
      areaWarning: true,
      discArea: 'CLINIC',
      orderArea: 'LAB',
    });
    const row = await e2e.prisma.verification.findUniqueOrThrow({
      where: { id: res.body.id },
    });
    expect(row).toMatchObject({
      areaWarning: true,
      discArea: 'CLINIC',
      orderArea: 'LAB',
    });
  });

  it('reports by the order area: a lab disc on a clinic order counts for the clinic', async () => {
    const proc = (
      await e2e.prisma.orderProcedure.findFirstOrThrow({
        where: { orderId: clinicOrderId },
      })
    ).id;
    const res = await verify(clinicOrderId, proc, {
      discId: delivered.lab,
      pieces: 3,
    }).expect(201);
    expect(res.body).toMatchObject({
      orderArea: 'CLINIC',
      discArea: 'LAB',
      areaWarning: true,
    });
  });

  it('refuses a procedure pending quote or rejected, and a disc never delivered', async () => {
    expect(
      (
        await verify(order.id, procedureId('Apoyo'), {
          discId: delivered.lab,
          pieces: 1,
        }).expect(422)
      ).body.code,
    ).toBe('PROCEDURE_NOT_VERIFIABLE');
    expect(
      (
        await verify(order.id, procedureId('Carilla'), {
          discId: delivered.lab,
          pieces: 1,
        }).expect(422)
      ).body.code,
    ).toBe('PROCEDURE_NOT_VERIFIABLE');
    expect(
      (
        await verify(order.id, procedureId('Corona'), {
          discId: unsent,
          pieces: 1,
        }).expect(422)
      ).body.code,
    ).toBe('DISC_NOT_DELIVERED');
  });

  it('refuses a repeated confirmation, bad input and unknown things', async () => {
    expect(
      (
        await verify(order.id, procedureId('Corona'), {
          discId: delivered.lab,
          pieces: 3,
        }).expect(409)
      ).body.code,
    ).toBe('VERIFICATION_EXISTS');
    await verify(order.id, procedureId('Corona'), {
      discId: delivered.lab,
      pieces: 0,
    }).expect(400);
    await verify(order.id, procedureId('Corona'), {
      discId: delivered.lab,
      pieces: 1.5,
    }).expect(400);
    await verify(order.id, procedureId('Corona'), {
      discId: 'no-es-uuid',
      pieces: 1,
    }).expect(400);
    const unknown = '123e4567-e89b-12d3-a456-426614174000';
    expect(
      (
        await verify(unknown, procedureId('Corona'), {
          discId: delivered.lab,
          pieces: 1,
        }).expect(404)
      ).body.code,
    ).toBe('ORDER_NOT_FOUND');
    expect(
      (
        await verify(order.id, unknown, {
          discId: delivered.lab,
          pieces: 1,
        }).expect(404)
      ).body.code,
    ).toBe('PROCEDURE_NOT_FOUND');
    expect(
      (
        await verify(order.id, procedureId('Corona'), {
          discId: unknown,
          pieces: 1,
        }).expect(404)
      ).body.code,
    ).toBe('DISC_NOT_FOUND');
    await e2e
      .asAdmin(api().get(`/api/orders/${unknown}/verifications`))
      .expect(404);
  });

  it('shows what is missing or extra per procedure and derives the order status', async () => {
    const status = async () =>
      (
        await e2e
          .asAdmin(api().get(`/api/orders/${order.id}/verification-status`))
          .expect(200)
      ).body;
    const body = await status();
    // Corona pidió 3: se confirmaron 3 (disco de laboratorio) + 1 (disco de clínica) = 4 → sobra 1
    const crown = body.lines.find(
      (l: { workType: string }) => l.workType === 'Corona',
    );
    expect(crown).toMatchObject({
      requested: 3,
      valid: 4,
      difference: 1,
      status: 'DISCREPANCY',
      discrepancy: 'EXCESS',
    });
    // Apoyo (pendiente de cotización) y Carilla (rechazada) nunca generan discrepancia
    expect(
      body.lines.filter(
        (l: { discrepancy: unknown }) => l.discrepancy !== null,
      ),
    ).toHaveLength(1);
    expect(body.status).toBe('DISCREPANCIES');
    expect(body.progress).toMatchObject({
      pendingQuoteLines: 1,
      totalLines: 1,
    });

    // el pedido exacto de la orden de clínica (3 piezas, 3 confirmadas) la deja completa
    const clinic = (
      await e2e
        .asAdmin(api().get(`/api/orders/${clinicOrderId}/verification-status`))
        .expect(200)
    ).body;
    expect(clinic).toMatchObject({
      status: 'COMPLETE',
      progress: { percent: 100, requested: 3, valid: 3 },
    });
  });

  it('404 for the status of an unknown order', async () => {
    await e2e
      .asAdmin(
        api().get(
          '/api/orders/123e4567-e89b-12d3-a456-426614174000/verification-status',
        ),
      )
      .expect(404);
    await e2e
      .asTech(api().get(`/api/orders/${order.id}/verification-status`))
      .expect(403);
  });

  describe('reprocesses', () => {
    const reprocess = (orderId: string, procId: string, body: object) =>
      e2e
        .asAdmin(
          api().post(`/api/orders/${orderId}/procedures/${procId}/reprocesses`),
        )
        .send(body);
    let originalId: string;

    beforeAll(async () => {
      originalId = (
        await e2e.prisma.verification.findFirstOrThrow({
          where: { procedureId: procedureId('Corona'), discId: delivered.lab },
        })
      ).id;
    });

    it('records the reprocess with its reason, leaves the original milling untouched and does not add valid pieces', async () => {
      const before = await e2e
        .asAdmin(api().get(`/api/orders/${order.id}/verification-status`))
        .expect(200);
      const res = await reprocess(order.id, procedureId('Corona'), {
        originalVerificationId: originalId,
        discId: delivered.clinic,
        pieces: 1,
        reason: '  Fresa rota  en la pieza ',
      }).expect(201);
      expect(res.body).toMatchObject({
        orderId: order.id,
        originalVerificationId: originalId,
        discId: delivered.clinic,
        pieces: 1,
        reason: 'Fresa rota en la pieza',
      });
      expect(keysOf(res.body)).toEqual([
        'createdAt',
        'createdById',
        'discId',
        'id',
        'orderId',
        'originalVerificationId',
        'pieces',
        'procedureId',
        'reason',
      ]);

      const original = await e2e.prisma.verification.findUniqueOrThrow({
        where: { id: originalId },
      });
      expect(original).toMatchObject({ pieces: 3, discId: delivered.lab });

      const after = (
        await e2e
          .asAdmin(api().get(`/api/orders/${order.id}/verification-status`))
          .expect(200)
      ).body;
      expect(after.progress.valid).toBe(before.body.progress.valid); // no se cuenta dos veces
      expect(after.progress.physical).toBe(before.body.progress.physical + 1);
      expect(
        after.lines.find((l: { workType: string }) => l.workType === 'Corona')
          .reprocessed,
      ).toBe(1);

      const list = await e2e
        .asAdmin(api().get(`/api/orders/${order.id}/reprocesses`))
        .expect(200);
      expect(list.body).toHaveLength(1);
    });

    it('requires a reason and validates the rest', async () => {
      const ok = {
        originalVerificationId: originalId,
        discId: delivered.lab,
        pieces: 1,
        reason: 'Pieza fracturada',
      };
      expect(
        (
          await reprocess(order.id, procedureId('Corona'), {
            ...ok,
            reason: '  ',
          }).expect(422)
        ).body.code,
      ).toBe('REPROCESS_REASON_REQUIRED');
      await reprocess(order.id, procedureId('Corona'), {
        ...ok,
        pieces: 0,
      }).expect(400);
      await reprocess(order.id, procedureId('Corona'), {
        ...ok,
        discId: 'x',
      }).expect(400);
      expect(
        (
          await reprocess(order.id, procedureId('Corona'), {
            ...ok,
            discId: unsent,
          }).expect(422)
        ).body.code,
      ).toBe('DISC_NOT_DELIVERED');
      expect(
        (await reprocess(order.id, procedureId('Apoyo'), ok).expect(404)).body
          .code,
      ).toBe('VERIFICATION_NOT_FOUND');
      expect(await e2e.prisma.reprocess.count()).toBe(1);
    });

    it('is closed to technicians and anonymous, and 404 for an unknown order', async () => {
      await e2e
        .asTech(api().get(`/api/orders/${order.id}/reprocesses`))
        .expect(403);
      await api().get(`/api/orders/${order.id}/reprocesses`).expect(401);
      await e2e
        .asAdmin(
          api().get(
            '/api/orders/123e4567-e89b-12d3-a456-426614174000/reprocesses',
          ),
        )
        .expect(404);
    });
  });

  it('concurrency: two simultaneous confirmations of the same procedure and disc — exactly one counts', async () => {
    const proc = procedureId('Corona');
    // un disco más: se entrega y se prueba con él
    const spare = (
      await e2e.prisma.disc.findMany({ where: { status: 'AVAILABLE' } })
    ).find((d) => d.id === unsent)!;
    await e2e
      .asAdmin(api().put(`${DISCS}/${spare.id}/number`))
      .send({ series: 'PM', sequence: 10 })
      .expect(200);
    await e2e
      .asAdmin(api().post(`${DISCS}/${spare.id}/delivery`))
      .send({ recipientId: edgar })
      .expect(201);
    const results = await Promise.all([
      verify(order.id, proc, { discId: spare.id, pieces: 1 }),
      verify(order.id, proc, { discId: spare.id, pieces: 1 }),
    ]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);
    expect(
      await e2e.prisma.verification.count({
        where: { procedureId: proc, discId: spare.id },
      }),
    ).toBe(1);
  });
});
