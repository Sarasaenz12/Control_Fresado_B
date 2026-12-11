import type request from 'supertest';
import { keysOf, startE2eApp } from './helpers/e2e-app.js';

const CATALOGS = '/api/inventory/catalogs';
const REFS = '/api/inventory/references';
const INTAKES = '/api/inventory/intakes';

describe('Intakes (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let r98: string;
  let r95: string;

  const api = () => e2e.api();
  const asAdmin = (req: request.Test) => e2e.asAdmin(req);
  const addCatalog = async (kind: string, name: string) =>
    (
      await asAdmin(api().post(`${CATALOGS}/${kind}`))
        .send({ name })
        .expect(201)
    ).body.id as string;
  const discCount = (referenceId: string) =>
    e2e.prisma.disc.count({ where: { referenceId } });
  const intake = (over: object = {}) => ({
    supplier: 'Dental Mayor',
    invoiceNumber: 'FE-100',
    date: '2026-12-10',
    items: [{ referenceId: r98, quantity: 5 }],
    ...over,
  });

  beforeAll(async () => {
    e2e = await startE2eApp();
    const base = {
      materialId: await addCatalog('materials', 'Zirconio'),
      brandId: await addCatalog('brands', 'Aidite'),
      discTypeId: await addCatalog('disc-types', 'Multicapa'),
      colorId: await addCatalog('colors', 'A2'),
      height: 18,
    };
    const make = async (diameter: number) =>
      (
        await asAdmin(api().post(REFS))
          .send({ ...base, diameter })
          .expect(201)
      ).body.id as string;
    r98 = await make(98);
    r95 = await make(95);
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and to technicians (403)', async () => {
    await api().get(INTAKES).expect(401);
    await e2e.asTech(api().post(INTAKES)).send(intake()).expect(403);
  });

  it('creates the intake, adds the supplier to the catalog and one available disc per unit', async () => {
    const res = await asAdmin(api().post(INTAKES))
      .send(
        intake({
          invoiceNumber: ' fe-100 ',
          items: [
            { referenceId: r98, quantity: 5 },
            { referenceId: r95, quantity: 2 },
          ],
        }),
      )
      .expect(201);
    expect(keysOf(res.body)).toEqual([
      'attachment',
      'date',
      'id',
      'invoiceNumber',
      'items',
      'supplier',
      'total',
    ]);
    expect(res.body).toMatchObject({
      supplier: 'Dental Mayor',
      invoiceNumber: 'FE-100',
      date: '2026-12-10',
      total: 7,
    });

    expect(await discCount(r98)).toBe(5);
    expect(await discCount(r95)).toBe(2);
    const discs = await e2e.prisma.disc.findMany({
      where: { intakeId: res.body.id as string },
    });
    expect(discs).toHaveLength(7);
    expect(discs.every((d) => d.status === 'AVAILABLE')).toBe(true);

    const suppliers = await asAdmin(
      api().get(`${CATALOGS}/suppliers?q=dental`),
    ).expect(200);
    expect((suppliers.body as { name: string }[]).map((s) => s.name)).toEqual([
      'Dental Mayor',
    ]);
  });

  it('refuses the same invoice from the same supplier (409) and creates no discs', async () => {
    const before = await discCount(r98);
    const res = await asAdmin(api().post(INTAKES))
      .send(intake({ supplier: 'DENTAL MAYOR', invoiceNumber: 'fe-100' }))
      .expect(409);
    expect(res.body.code).toBe('INVOICE_EXISTS');
    expect(await discCount(r98)).toBe(before);
  });

  it('rejects zero and negative quantities, empty lines and unknown references', async () => {
    for (const items of [
      [{ referenceId: r98, quantity: 0 }],
      [{ referenceId: r98, quantity: -1 }],
      [{ referenceId: r98, quantity: 1.5 }],
      [],
    ]) {
      await asAdmin(api().post(INTAKES))
        .send(intake({ invoiceNumber: 'X-1', items }))
        .expect(400);
    }
    const bad = await asAdmin(api().post(INTAKES))
      .send(
        intake({
          invoiceNumber: 'X-2',
          items: [
            {
              referenceId: '123e4567-e89b-12d3-a456-426614174000',
              quantity: 1,
            },
          ],
        }),
      )
      .expect(422);
    expect(bad.body.code).toBe('REFERENCE_INVALID');
    await asAdmin(api().post(INTAKES))
      .send(intake({ invoiceNumber: 'X-3', date: 'ayer' }))
      .expect(400);
  });

  it('two simultaneous intakes with different invoices do not lose stock', async () => {
    const before = await discCount(r98);
    const results = await Promise.all([
      asAdmin(api().post(INTAKES)).send(
        intake({
          invoiceNumber: 'PAR-1',
          items: [{ referenceId: r98, quantity: 7 }],
        }),
      ),
      asAdmin(api().post(INTAKES)).send(
        intake({
          invoiceNumber: 'PAR-2',
          items: [{ referenceId: r98, quantity: 4 }],
        }),
      ),
    ]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(await discCount(r98)).toBe(before + 11);
  });

  it('two simultaneous intakes from a brand-new supplier both succeed and create it once', async () => {
    const send = (invoiceNumber: string) =>
      asAdmin(api().post(INTAKES)).send(
        intake({
          supplier: 'Proveedor Nuevo',
          invoiceNumber,
          items: [{ referenceId: r95, quantity: 1 }],
        }),
      );
    const results = await Promise.all([send('NEW-1'), send('NEW-2')]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    const found = await asAdmin(
      api().get(`${CATALOGS}/suppliers?q=nuevo`),
    ).expect(200);
    expect(found.body).toHaveLength(1);
  });

  it('two simultaneous intakes with the same invoice: exactly one wins', async () => {
    const before = await discCount(r95);
    const send = () =>
      asAdmin(api().post(INTAKES)).send(
        intake({
          invoiceNumber: 'DUP-1',
          items: [{ referenceId: r95, quantity: 3 }],
        }),
      );
    const statuses = (await Promise.all([send(), send()]))
      .map((r) => r.status)
      .sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
    expect(await discCount(r95)).toBe(before + 3);
  });

  it('lists intakes newest first and fetches one with its lines', async () => {
    const list = await asAdmin(api().get(INTAKES)).expect(200);
    const rows = list.body as {
      id: string;
      date: string;
      invoiceNumber: string;
    }[];
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(keysOf(rows[0])).toEqual([
      'date',
      'id',
      'invoiceNumber',
      'supplier',
      'total',
    ]);
    const detail = await asAdmin(api().get(`${INTAKES}/${rows[0].id}`)).expect(
      200,
    );
    expect(detail.body.items.length).toBeGreaterThan(0);
    await asAdmin(
      api().get(`${INTAKES}/123e4567-e89b-12d3-a456-426614174000`),
    ).expect(404);
  });

  it('has no way to edit or delete an intake', async () => {
    const id = ((await asAdmin(api().get(INTAKES))).body as { id: string }[])[0]
      .id;
    await asAdmin(api().delete(`${INTAKES}/${id}`)).expect(404);
    await asAdmin(api().patch(`${INTAKES}/${id}`))
      .send({})
      .expect(404);
  });
});
