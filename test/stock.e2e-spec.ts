import type request from 'supertest';
import { keysOf, startE2eApp } from './helpers/e2e-app.js';

const CATALOGS = '/api/inventory/catalogs';
const REFS = '/api/inventory/references';
const INTAKES = '/api/inventory/intakes';
const STOCK = '/api/inventory/stock';

interface Row {
  referenceId: string;
  name: string;
  available: number;
  inUse: number;
  retired: number;
  lowStock: boolean;
}

describe('Stock (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let zirconia: string;
  let a2: string;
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
  const rows = async (query = '') =>
    (await asAdmin(api().get(`${STOCK}${query}`)).expect(200)).body as Row[];

  beforeAll(async () => {
    e2e = await startE2eApp();
    zirconia = await addCatalog('materials', 'Zirconio');
    a2 = await addCatalog('colors', 'A2');
    const base = {
      materialId: zirconia,
      brandId: await addCatalog('brands', 'Aidite'),
      discTypeId: await addCatalog('disc-types', 'Multicapa'),
      colorId: a2,
      height: 18,
    };
    const make = async (diameter: number, minStock?: number) =>
      (
        await asAdmin(api().post(REFS))
          .send({ ...base, diameter, minStock })
          .expect(201)
      ).body.id as string;
    r98 = await make(98, 3);
    r95 = await make(95);
    await asAdmin(api().post(INTAKES))
      .send({
        supplier: 'Dental Mayor',
        invoiceNumber: 'S-1',
        date: '2026-12-10',
        items: [{ referenceId: r98, quantity: 4 }],
      })
      .expect(201);
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and technicians (403)', async () => {
    await api().get(STOCK).expect(401);
    await e2e.asTech(api().get(STOCK)).expect(403);
  });

  it('counts discs by state per reference with minimal fields', async () => {
    const all = await rows();
    expect(keysOf(all[0])).toEqual([
      'available',
      'brand',
      'discType',
      'inUse',
      'lowStock',
      'material',
      'minStock',
      'name',
      'referenceId',
      'retired',
      'usesGeneralMin',
    ]);
    const row98 = all.find((r) => r.referenceId === r98)!;
    expect(row98).toMatchObject({
      name: '98×18 A2',
      available: 4,
      inUse: 0,
      retired: 0,
      lowStock: false,
    });
    expect(all.find((r) => r.referenceId === r95)).toMatchObject({
      available: 0,
      lowStock: false,
    });
  });

  it('flags low stock when available drops below the minimum; deleted discs do not count', async () => {
    const discs = await e2e.prisma.disc.findMany({
      where: { referenceId: r98 },
      orderBy: { id: 'asc' },
    });
    await e2e.prisma.disc.update({
      where: { id: discs[0].id },
      data: { status: 'IN_USE' },
    });
    await e2e.prisma.disc.update({
      where: { id: discs[1].id },
      data: { status: 'RETIRED' },
    });
    await e2e.prisma.disc.update({
      where: { id: discs[2].id },
      data: { status: 'DELETED' },
    });

    const row = (await rows()).find((r) => r.referenceId === r98)!;
    expect(row).toMatchObject({
      available: 1,
      inUse: 1,
      retired: 1,
      lowStock: true,
    });
    expect((await rows('?onlyLow=true')).map((r) => r.referenceId)).toEqual([
      r98,
    ]);
  });

  it('filters by material, size and color, and validates the query', async () => {
    expect(
      await rows(`?materialId=${zirconia}&colorId=${a2}&diameter=95&height=18`),
    ).toHaveLength(1);
    expect(await rows('?diameter=98')).toHaveLength(1);
    await asAdmin(api().get(`${STOCK}?diameter=abc`)).expect(400);
    await asAdmin(api().get(`${STOCK}?materialId=no-es-uuid`)).expect(400);
  });

  it('has a general minimum for references without their own, only for Camila, with its trace', async () => {
    const MIN = `${STOCK}/minimum`;
    await e2e.asTech(api().get(MIN)).expect(403);
    expect((await asAdmin(api().get(MIN)).expect(200)).body).toEqual({
      minStock: null,
    });
    await asAdmin(api().put(MIN)).send({ minStock: -1 }).expect(400);
    await asAdmin(api().put(MIN)).send({ minStock: 2 }).expect(200);
    expect((await rows()).find((r) => r.referenceId === r95)).toMatchObject({
      minStock: 2,
      usesGeneralMin: true,
      lowStock: true,
    });
    await asAdmin(api().put(MIN)).send({ minStock: null }).expect(200);
    expect((await rows()).find((r) => r.referenceId === r95)).toMatchObject({
      minStock: null,
      lowStock: false,
    });
    const trail = await e2e.prisma.auditEntry.findMany({
      where: { action: 'GENERAL_MIN_STOCK_SET' },
      orderBy: { occurredAt: 'asc' },
    });
    expect(trail.map((t) => [t.before, t.after])).toEqual([
      [{ minStock: null }, { minStock: 2 }],
      [{ minStock: 2 }, { minStock: null }],
    ]);
  });
});
