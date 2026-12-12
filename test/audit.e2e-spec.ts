import { keysOf, startE2eApp } from './helpers/e2e-app.js';

const AUDIT = '/api/audit';
const CATALOGS = '/api/inventory/catalogs';
const DISCS = '/api/discs';

describe('Bitácora de auditoría (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let admin: string;
  let edgar: string;
  let discId: string;
  let order: { id: string; procedures: { id: string }[] };

  const api = () => e2e.api();
  const add = async (kind: string, name: string) =>
    (
      await e2e
        .asAdmin(api().post(`${CATALOGS}/${kind}`))
        .send({ name })
        .expect(201)
    ).body.id as string;
  const list = async (query = '') =>
    (await e2e.asAdmin(api().get(`${AUDIT}${query}`)).expect(200)).body as {
      items: {
        id: string;
        occurredAt: string;
        actorId: string | null;
        actorName: string | null;
        action: string;
        entity: string;
        entityId: string;
        before: unknown;
        after: unknown;
        reason: string | null;
      }[];
      total: number;
    };
  const actions = async (query = '') =>
    (await list(query)).items.map((i) => i.action);

  beforeAll(async () => {
    e2e = await startE2eApp();
    admin = (
      await e2e.prisma.user.findUniqueOrThrow({
        where: { email: 'admin@test.lab' },
      })
    ).id;
    edgar = (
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
          number: '00070',
          client: 'Dra. Demo',
          area: 'LAB',
          procedures: [{ workType: 'Corona', pieces: 2 }],
        })
        .expect(201)
    ).body;
    const procedure = order.procedures[0].id;
    await e2e
      .asAdmin(api().put(`/api/orders/${order.id}/area`))
      .send({ area: 'CLINIC' })
      .expect(200);
    await e2e
      .asAdmin(
        api().put(
          `/api/orders/${order.id}/procedures/${procedure}/authorization`,
        ),
      )
      .send({ authorization: 'PENDING_QUOTE' })
      .expect(200);
    await e2e
      .asAdmin(
        api().put(
          `/api/orders/${order.id}/procedures/${procedure}/authorization`,
        ),
      )
      .send({ authorization: 'AUTHORIZED' })
      .expect(200);
    await e2e
      .asTech(
        api().put(
          `/api/production/orders/${order.id}/procedures/${procedure}/state`,
        ),
      )
      .send({ state: 'IN_PRODUCTION' })
      .expect(200);
    const verification = (
      await e2e
        .asAdmin(
          api().post(
            `/api/orders/${order.id}/procedures/${procedure}/verifications`,
          ),
        )
        .send({ discId, pieces: 2 })
        .expect(201)
    ).body;
    await e2e
      .asAdmin(
        api().post(
          `/api/orders/${order.id}/procedures/${procedure}/reprocesses`,
        ),
      )
      .send({
        originalVerificationId: verification.id,
        discId,
        pieces: 1,
        reason: 'Fractura en el fresado',
      })
      .expect(201);
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and technicians (403)', async () => {
    await api().get(AUDIT).expect(401);
    expect((await e2e.asTech(api().get(AUDIT)).expect(403)).body.code).toBe(
      'FORBIDDEN',
    );
  });

  it('records every kind of change, with the right author, newest first', async () => {
    const { items, total } = await list('?limit=200');
    expect(total).toBe(items.length);
    const seen = new Set(items.map((i) => i.action));
    for (const action of [
      'CATALOG_ITEM_CREATED',
      'REFERENCE_CREATED',
      'INTAKE_CREATED',
      'DISC_NUMBER_ASSIGNED',
      'DISC_DELIVERED',
      'ORDER_CREATED',
      'ORDER_AREA_CHANGED',
      'ORDER_PROCEDURE_AUTHORIZATION_CHANGED',
      'PRODUCTION_STATE_CHANGED',
      'VERIFICATION_CREATED',
      'REPROCESS_CREATED',
    ]) {
      expect(seen).toContain(action);
    }
    const times = items.map((i) => Date.parse(i.occurredAt));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(keysOf(items[0])).toEqual([
      'action',
      'actorId',
      'actorName',
      'after',
      'before',
      'entity',
      'entityId',
      'id',
      'occurredAt',
      'reason',
    ]);
  });

  it('keeps who, before and after, and the reason', async () => {
    const assigned = (
      await list(`?action=DISC_NUMBER_ASSIGNED&entityId=${discId}`)
    ).items[0];
    expect(assigned).toMatchObject({
      actorId: admin,
      actorName: 'Admin',
      entity: 'Disc',
      before: { series: null, sequence: null },
      after: { series: 'NUMERIC', sequence: 228 },
    });

    const area = (await list(`?action=ORDER_AREA_CHANGED&entityId=${order.id}`))
      .items[0];
    expect(area).toMatchObject({
      before: { area: 'LAB' },
      after: { area: 'CLINIC' },
    });

    const reprocess = (await list('?action=REPROCESS_CREATED')).items[0];
    expect(reprocess.reason).toBe('Fractura en el fresado');
  });

  it('puts the technician as the author of what the technician did', async () => {
    const move = (await list('?action=PRODUCTION_STATE_CHANGED')).items[0];
    expect(move).toMatchObject({
      actorId: edgar,
      actorName: 'Tech',
      after: { state: 'IN_PRODUCTION' },
    });
  });

  it('filters by user, by record, by day and pages the results', async () => {
    expect(
      (await list(`?actorId=${edgar}`)).items.every((i) => i.actorId === edgar),
    ).toBe(true);
    const ofOrder = await list(`?entity=Order&entityId=${order.id}`);
    expect(
      ofOrder.items.map((i) => i.action).sort((a, b) => a.localeCompare(b)),
    ).toEqual(['ORDER_AREA_CHANGED', 'ORDER_CREATED']);

    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
    }).format(new Date());
    expect(
      (await list(`?from=${today}&to=${today}&limit=200`)).total,
    ).toBeGreaterThan(5);
    expect((await list('?from=2020-01-01&to=2020-01-02')).items).toEqual([]);

    const first = await list('?limit=2&offset=0');
    const second = await list('?limit=2&offset=2');
    expect(first.items).toHaveLength(2);
    expect(first.total).toBeGreaterThan(4);
    expect(second.items.map((i) => i.id)).not.toEqual(
      first.items.map((i) => i.id),
    );
  });

  it('refuses bad filters', async () => {
    expect(
      (await e2e.asAdmin(api().get(`${AUDIT}?from=2026-02-30`)).expect(422))
        .body.code,
    ).toBe('AUDIT_DATE_INVALID');
    expect(
      (
        await e2e
          .asAdmin(api().get(`${AUDIT}?from=2026-12-12&to=2026-12-11`))
          .expect(422)
      ).body.code,
    ).toBe('AUDIT_RANGE_INVALID');
    await e2e.asAdmin(api().get(`${AUDIT}?actorId=no`)).expect(400);
    await e2e.asAdmin(api().get(`${AUDIT}?limit=999`)).expect(400);
  });

  it('a refused change leaves no trace (the audit row is in the same transaction)', async () => {
    const before = (await list()).total;
    await e2e
      .asAdmin(api().put(`${DISCS}/${discId}/number`))
      .send({ series: 'NUMERIC', sequence: 229 })
      .expect(409); // ya tiene número
    expect((await list()).total).toBe(before);
  });

  it('never stores a password or its hash when users change', async () => {
    const created = (
      await e2e
        .asAdmin(api().post('/api/users'))
        .send({
          email: 'nueva@test.lab',
          name: 'Nueva',
          role: 'TECHNICIAN',
          password: 'long-enough-pass',
        })
        .expect(201)
    ).body;
    await e2e
      .asAdmin(api().put(`/api/users/${created.id}/password`))
      .send({ password: 'another-long-pass' })
      .expect(204);
    await e2e
      .asAdmin(api().patch(`/api/users/${created.id}`))
      .send({ active: false })
      .expect(200);

    const entries = (await list(`?entity=User&entityId=${created.id}`)).items;
    expect(entries.map((e) => e.action)).toEqual([
      'USER_UPDATED',
      'USER_UPDATED',
      'USER_CREATED',
    ]);
    expect(
      entries.find(
        (e) => (e.after as { passwordChanged?: boolean }).passwordChanged,
      ),
    ).toBeDefined();
    expect(JSON.stringify(entries)).not.toMatch(
      /\$2[aby]\$|long-enough-pass|another-long-pass|passwordHash/,
    );
  });

  it('is immutable: the database itself refuses UPDATE and DELETE', async () => {
    const id = (await list()).items[0].id;
    await expect(
      e2e.prisma
        .$executeRaw`UPDATE "AuditEntry" SET "reason" = 'cambiado' WHERE id = ${id}`,
    ).rejects.toThrow(/solo escritura/);
    await expect(
      e2e.prisma.$executeRaw`DELETE FROM "AuditEntry" WHERE id = ${id}`,
    ).rejects.toThrow(/solo escritura/);
    await expect(
      e2e.prisma.auditEntry.updateMany({ data: { reason: 'x' } }),
    ).rejects.toThrow();
    await expect(e2e.prisma.auditEntry.deleteMany()).rejects.toThrow();
    expect((await list()).items.some((i) => i.id === id)).toBe(true);
  });

  it('has no routes to write, edit or delete it', async () => {
    await e2e.asAdmin(api().post(AUDIT)).send({}).expect(404);
    await e2e
      .asAdmin(api().put(`${AUDIT}/x`))
      .send({})
      .expect(404);
    await e2e.asAdmin(api().delete(`${AUDIT}/x`)).expect(404);
  });
});
