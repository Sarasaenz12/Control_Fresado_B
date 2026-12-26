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
      'milledOn',
      'notes',
      'orderArea',
      'orderId',
      'pieces',
      'procedureId',
      'revertedAt',
      'revertedById',
      'revertReason',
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

  it('confirms several discs at once with the milling day and notes, all or none', async () => {
    const { id, procedures } = await createOrder('00042', 'LAB', [
      { workType: 'Corona', pieces: 4 },
    ]);
    const url = `/api/orders/${id}/procedures/${procedures[0].id}/milling`;
    const send = (body: object) => e2e.asAdmin(api().post(url)).send(body);
    const entries = [
      { discId: delivered.lab, pieces: 3 },
      { discId: delivered.clinic, pieces: 1 },
    ];
    await e2e.asTech(api().post(url)).send({ entries }).expect(403);
    await send({ entries: [] }).expect(400);
    await send({ entries, milledOn: '2026-02-30' }).expect(400);
    const failed = await send({
      entries: [entries[0], { discId: unsent, pieces: 1 }],
    }).expect(422);
    expect(failed.body.code).toBe('DISC_NOT_DELIVERED');
    expect(
      await e2e.prisma.verification.count({ where: { orderId: id } }),
    ).toBe(0);

    const saved = await send({
      entries,
      milledOn: '2026-12-10',
      notes: 'Dos discos',
    }).expect(201);
    expect(saved.body).toMatchObject([
      { pieces: 3, milledOn: '2026-12-10', notes: 'Dos discos' },
      { pieces: 1, milledOn: '2026-12-10', areaWarning: true },
    ]);
    const status = await e2e
      .asAdmin(api().get(`/api/orders/${id}/verification-status`))
      .expect(200);
    expect(status.body.status).toBe('COMPLETE');
    // Uno de los dos ya estaba confirmado: el otro tampoco se guarda dos veces.
    const again = await send({ entries }).expect(409);
    expect(again.body.code).toBe('VERIFICATION_EXISTS');
  });

  it('accepts a procedure waiting for a quote; refuses a rejected one and a disc never delivered', async () => {
    const { body } = await verify(order.id, procedureId('Apoyo'), {
      discId: delivered.lab,
      pieces: 1,
    }).expect(201);
    await e2e
      .asAdmin(
        api().post(`/api/orders/${order.id}/verifications/${body.id}/revert`),
      )
      .send({ reason: 'Solo era una prueba' });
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
    // Apoyo (sin fresar) y Carilla (rechazada) no generan discrepancia
    expect(
      body.lines.filter(
        (l: { discrepancy: unknown }) => l.discrepancy !== null,
      ),
    ).toHaveLength(1);
    expect(body.status).toBe('DISCREPANCIES');
    expect(body.progress).toMatchObject({
      verifiedLines: 0,
      totalLines: 2,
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

  it('lists the discrepancies of every order with its number and client; closed to technicians', async () => {
    const res = await e2e.asAdmin(api().get('/api/discrepancies')).expect(200);
    const crown = (res.body as { procedureId: string }[]).find(
      (d) => d.procedureId === procedureId('Corona'),
    );
    expect(crown).toMatchObject({
      orderId: order.id,
      client: 'Cliente Verif',
      area: 'LAB',
      workType: 'Corona',
      requested: 3,
      valid: 4,
      difference: 1,
      discrepancy: 'EXCESS',
      detectedAt: expect.any(String),
    });
    // la orden de clínica está completa: no aparece
    expect(
      (res.body as { orderId: string }[]).some(
        (d) => d.orderId === clinicOrderId,
      ),
    ).toBe(false);
    await e2e.asTech(api().get('/api/discrepancies')).expect(403);
    await api().get('/api/discrepancies').expect(401);
  });

  it('lists the millings and reprocesses made with a disc, with their order; closed to technicians', async () => {
    const res = await e2e
      .asAdmin(api().get(`/api/discs/${delivered.lab}/milling`))
      .expect(200);
    expect(res.body.verifications.length).toBeGreaterThan(0);
    expect(
      (res.body.verifications as { discId: string }[]).every(
        (v) => v.discId === delivered.lab,
      ),
    ).toBe(true);
    expect(res.body.verifications[0]).toMatchObject({
      client: 'Cliente Verif',
      workType: expect.any(String),
    });
    expect(Array.isArray(res.body.reprocesses)).toBe(true);
    await e2e
      .asTech(api().get(`/api/discs/${delivered.lab}/milling`))
      .expect(403);
    await e2e
      .asAdmin(
        api().get('/api/discs/00000000-0000-4000-8000-000000000000/milling'),
      )
      .expect(404);
  });

  it('summarizes every order by verification status and lists what is left to verify; closed to technicians', async () => {
    const res = await e2e
      .asAdmin(api().get('/api/verification/overview'))
      .expect(200);
    expect(res.body.counts).toMatchObject({
      DISCREPANCIES: expect.any(Number),
      COMPLETE: expect.any(Number),
    });
    expect(res.body.counts.DISCREPANCIES).toBeGreaterThanOrEqual(1); // la orden con la Corona de más
    expect(res.body.counts.COMPLETE).toBeGreaterThanOrEqual(1); // la de clínica
    const ids = (
      res.body.toVerify as { orderId: string; status: string }[]
    ).map((o) => o.orderId);
    expect(ids).not.toContain(clinicOrderId);
    expect(
      (res.body.toVerify as { status: string }[]).every((o) =>
        ['PENDING', 'PARTIAL'].includes(o.status),
      ),
    ).toBe(true);
    await e2e.asTech(api().get('/api/verification/overview')).expect(403);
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

    it('records a reprocess done with several discs, all or none', async () => {
      const { id, procedures } = await createOrder('00043', 'LAB', [
        { workType: 'Corona', pieces: 2 },
      ]);
      const url = `/api/orders/${id}/procedures/${procedures[0].id}`;
      const [milled] = (
        await e2e
          .asAdmin(api().post(`${url}/milling`))
          .send({ entries: [{ discId: delivered.lab, pieces: 2 }] })
          .expect(201)
      ).body;
      const send = (discIds: string[]) =>
        e2e.asAdmin(api().post(`${url}/reprocess-milling`)).send({
          originalVerificationId: milled.id,
          reason: 'Se fracturaron',
          entries: discIds.map((discId) => ({ discId, pieces: 1 })),
        });
      await e2e.asTech(api().post(`${url}/reprocess-milling`)).expect(403);
      await send([delivered.lab, unsent]).expect(422);
      const list = () =>
        e2e.asAdmin(api().get(`/api/orders/${id}/reprocesses`)).expect(200);
      expect((await list()).body).toEqual([]);
      const saved = await send([delivered.lab, delivered.clinic]).expect(201);
      expect(saved.body).toHaveLength(2);
      expect((await list()).body).toHaveLength(2);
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
        'revertedAt',
        'revertedById',
        'revertReason',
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

    it('lists every reprocess, newest first, with its order and procedure; closed to technicians', async () => {
      const res = await e2e.asAdmin(api().get('/api/reprocesses')).expect(200);
      expect(res.body[0]).toMatchObject({
        orderId: order.id,
        client: 'Cliente Verif',
        area: 'LAB',
        workType: 'Corona',
        reason: 'Fresa rota en la pieza',
        originalDiscId: expect.any(String),
      });
      expect(typeof res.body[0].orderNumber).toBe('string');
      await e2e.asTech(api().get('/api/reprocesses')).expect(403);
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
      expect(
        await e2e.prisma.reprocess.count({ where: { orderId: order.id } }),
      ).toBe(1);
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

  describe('revert (RF-036)', () => {
    const base = (orderId: string) => `/api/orders/${orderId}`;
    const revert = (
      url: string,
      reason: string,
      as: 'asAdmin' | 'asTech' = 'asAdmin',
    ) => e2e[as](api().post(url)).send({ reason });
    const reprocess = (
      o: { id: string },
      proc: string,
      originalVerificationId: string,
      reason: string,
    ) =>
      e2e
        .asAdmin(api().post(`${base(o.id)}/procedures/${proc}/reprocesses`))
        .send({
          originalVerificationId,
          discId: delivered.lab,
          pieces: 1,
          reason,
        });
    let own: { id: string; procedures: { id: string }[] };
    let first: { id: string };

    beforeAll(async () => {
      own = await createOrder('00080', 'LAB', [
        { workType: 'Corona Revert', pieces: 3 },
      ]);
      first = (
        await verify(own.id, own.procedures[0].id, {
          discId: delivered.lab,
          pieces: 5,
        }).expect(201)
      ).body;
    });

    it('is ADMIN only and needs a reason', async () => {
      await revert(
        `${base(own.id)}/verifications/${first.id}/revert`,
        'Disco equivocado',
        'asTech',
      ).expect(403);
      const res = await revert(
        `${base(own.id)}/verifications/${first.id}/revert`,
        'ab',
      ).expect(422);
      expect(res.body.code).toBe('REVERT_REASON_REQUIRED');
    });

    it('reverts with reason, keeps the row, frees the disc for the correction and audits it', async () => {
      const res = await revert(
        `${base(own.id)}/verifications/${first.id}/revert`,
        'Eran 3 piezas, no 5',
      ).expect(200);
      expect(res.body).toMatchObject({
        id: first.id,
        pieces: 5,
        revertReason: 'Eran 3 piezas, no 5',
      });
      expect(res.body.revertedAt).toEqual(expect.any(String));

      // Nada se borra: sigue en la lista, marcada. Y ya no cuenta.
      const listed = (
        await e2e
          .asAdmin(api().get(`${base(own.id)}/verifications`))
          .expect(200)
      ).body;
      expect(listed).toHaveLength(1);
      const status = (
        await e2e
          .asAdmin(api().get(`${base(own.id)}/verification-status`))
          .expect(200)
      ).body;
      expect(status.lines[0].valid).toBe(0);

      // La corrección es confirmar de nuevo con el mismo disco; la original queda intacta.
      const corrected = (
        await verify(own.id, own.procedures[0].id, {
          discId: delivered.lab,
          pieces: 3,
        }).expect(201)
      ).body;
      expect(corrected.id).not.toBe(first.id);
      expect(
        await e2e.prisma.verification.count({
          where: { procedureId: own.procedures[0].id },
        }),
      ).toBe(2);
      // Pero el par vigente sigue siendo único.
      await verify(own.id, own.procedures[0].id, {
        discId: delivered.lab,
        pieces: 3,
      }).expect(409);

      const audit = (
        await e2e
          .asAdmin(
            api().get(
              `/api/audit?action=VERIFICATION_REVERTED&entityId=${first.id}`,
            ),
          )
          .expect(200)
      ).body;
      expect(audit.items[0]).toMatchObject({
        reason: 'Eran 3 piezas, no 5',
        before: { reverted: false },
        after: { reverted: true },
      });
    });

    it('cannot revert twice, nor a record of another order', async () => {
      const again = await revert(
        `${base(own.id)}/verifications/${first.id}/revert`,
        'Otra vez',
      ).expect(409);
      expect(again.body.code).toBe('ALREADY_REVERTED');
      const other = await revert(
        `${base(clinicOrderId)}/verifications/${first.id}/revert`,
        'Otra orden',
      ).expect(404);
      expect(other.body.code).toBe('VERIFICATION_NOT_FOUND');
    });

    it('reprocesses: a milling with active reprocesses cannot be reverted until they are', async () => {
      const proc = own.procedures[0].id;
      const active = (
        await e2e
          .asAdmin(api().get(`${base(own.id)}/verifications`))
          .expect(200)
      ).body.find((v: { revertedAt: string | null }) => v.revertedAt === null);
      const rep = (
        await reprocess(own, proc, active.id, 'Fresa rota').expect(201)
      ).body;
      expect(
        (
          await revert(
            `${base(own.id)}/verifications/${active.id}/revert`,
            'Disco equivocado',
          ).expect(422)
        ).body.code,
      ).toBe('VERIFICATION_HAS_REPROCESSES');

      const reverted = await revert(
        `${base(own.id)}/reprocesses/${rep.id}/revert`,
        'Se registró por error',
      ).expect(200);
      expect(reverted.body).toMatchObject({
        id: rep.id,
        revertReason: 'Se registró por error',
      });
      expect(await e2e.prisma.reprocess.count({ where: { id: rep.id } })).toBe(
        1,
      );
      expect(
        (
          await revert(
            `${base(own.id)}/reprocesses/${rep.id}/revert`,
            'Otra vez',
          ).expect(409)
        ).body.code,
      ).toBe('ALREADY_REVERTED');

      await revert(
        `${base(own.id)}/verifications/${active.id}/revert`,
        'Disco equivocado',
      ).expect(200);
      // Un fresado revertido ya no admite reprocesos.
      expect(
        (await reprocess(own, proc, active.id, 'Fresa rota').expect(422)).body
          .code,
      ).toBe('VERIFICATION_REVERTED');
    });

    it('the database refuses a half-filled revert (reason, who and when go together)', async () => {
      await expect(
        e2e.prisma.verification.updateMany({
          where: { id: first.id },
          data: { revertReason: null },
        }),
      ).rejects.toThrow();
    });
  });

  it('records in the history when a discrepancy appears and when it resolves itself', async () => {
    const own = await createOrder('00090', 'LAB', [
      { workType: 'Corona Historial', pieces: 3 },
    ]);
    const proc = own.procedures[0].id;
    await verify(own.id, proc, { discId: delivered.lab, pieces: 2 }).expect(
      201,
    );
    await verify(own.id, proc, { discId: delivered.clinic, pieces: 1 }).expect(
      201,
    );
    const history = (
      await e2e
        .asAdmin(
          api().get(
            `/api/audit?entity=OrderProcedure&entityId=${proc}&limit=50&offset=0`,
          ),
        )
        .expect(200)
    ).body.items as {
      action: string;
      before: unknown;
      after: unknown;
      reason: string | null;
    }[];
    const changes = history
      .filter((e) => e.action.startsWith('DISCREPANCY_'))
      .reverse();
    expect(changes.map((e) => e.action)).toEqual([
      'DISCREPANCY_DETECTED',
      'DISCREPANCY_RESOLVED',
    ]);
    expect(changes[0].after).toMatchObject({
      discrepancy: 'SHORTAGE',
      difference: -1,
    });
    expect(changes[1]).toMatchObject({
      before: { discrepancy: 'SHORTAGE' },
      after: { discrepancy: null, valid: 3 },
    });
    expect(changes[1].reason).toMatch(/automática/i);

    const RESOLVED = '/api/discrepancies/resolved';
    const resolved = (await e2e.asAdmin(api().get(RESOLVED)).expect(200))
      .body as { procedureId: string }[];
    expect(resolved.filter((d) => d.procedureId === proc)).toEqual([
      expect.objectContaining({
        orderNumber: '00090',
        requested: 3,
        valid: 2,
        detectedAt: expect.any(String),
        resolvedAt: expect.any(String),
      }),
    ]);
    await e2e.asTech(api().get(RESOLVED)).expect(403);
  });
});
