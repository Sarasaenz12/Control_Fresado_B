import type request from 'supertest';
import { keysOf, startE2eApp } from './helpers/e2e-app.js';

const CATALOGS = '/api/inventory/catalogs';
const REFS = '/api/inventory/references';

describe('References (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  const ids = {} as Record<
    'material' | 'pmma' | 'brand' | 'type' | 'a2' | 'b1',
    string
  >;

  const api = () => e2e.api();
  const asAdmin = (req: request.Test) => e2e.asAdmin(req);
  const addCatalog = async (kind: string, name: string) =>
    (
      await asAdmin(api().post(`${CATALOGS}/${kind}`))
        .send({ name })
        .expect(201)
    ).body.id as string;
  const body = (over: object = {}) => ({
    materialId: ids.material,
    brandId: ids.brand,
    discTypeId: ids.type,
    colorId: ids.a2,
    diameter: 98,
    height: 18,
    ...over,
  });

  beforeAll(async () => {
    e2e = await startE2eApp();
    ids.material = await addCatalog('materials', 'Zirconio');
    ids.pmma = await addCatalog('materials', 'PMMA');
    ids.brand = await addCatalog('brands', 'Aidite');
    ids.type = await addCatalog('disc-types', 'Multicapa');
    ids.a2 = await addCatalog('colors', 'A2');
    ids.b1 = await addCatalog('colors', 'B1');
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and to technicians (403)', async () => {
    await api().get(REFS).expect(401);
    await api()
      .get(REFS)
      .set('Authorization', `Bearer ${e2e.techToken}`)
      .expect(403);
  });

  let refId: string;

  it('creates a reference and returns only what is needed', async () => {
    const res = await asAdmin(api().post(REFS))
      .send(body({ minStock: 3, code: 'AID-98-18-A2' }))
      .expect(201);
    expect(keysOf(res.body)).toEqual([
      'active',
      'brand',
      'code',
      'color',
      'diameter',
      'discType',
      'height',
      'id',
      'material',
      'minStock',
      'name',
    ]);
    expect(res.body).toMatchObject({
      name: '98×18 A2',
      material: 'Zirconio',
      brand: 'Aidite',
      minStock: 3,
    });
    refId = res.body.id as string;
  });

  it('refuses the same combination (409) but accepts another color', async () => {
    const dup = await asAdmin(api().post(REFS)).send(body()).expect(409);
    expect(dup.body.code).toBe('REFERENCE_EXISTS');
    await asAdmin(api().post(REFS))
      .send(body({ colorId: ids.b1 }))
      .expect(201);
  });

  it('rejects invalid input: bad ids, sizes and minimum stock (400) and foreign catalog items (422)', async () => {
    await asAdmin(api().post(REFS))
      .send(body({ materialId: 'nope' }))
      .expect(400);
    await asAdmin(api().post(REFS))
      .send(body({ diameter: 0 }))
      .expect(400);
    await asAdmin(api().post(REFS))
      .send(body({ height: 18.5 }))
      .expect(400);
    await asAdmin(api().post(REFS))
      .send(body({ minStock: -1 }))
      .expect(400);
    const wrongKind = await asAdmin(api().post(REFS))
      .send(body({ brandId: ids.material }))
      .expect(422);
    expect(wrongKind.body.code).toBe('CATALOG_ITEM_INVALID');
  });

  it('lists, filters by material and fetches one', async () => {
    await asAdmin(api().post(REFS))
      .send(body({ materialId: ids.pmma, diameter: 95 }))
      .expect(201);
    const all = await asAdmin(api().get(REFS)).expect(200);
    expect((all.body as { name: string }[]).map((r) => r.name)).toEqual([
      '95×18 A2',
      '98×18 A2',
      '98×18 B1',
    ]);
    const pmma = await asAdmin(
      api().get(`${REFS}?materialId=${ids.pmma}`),
    ).expect(200);
    expect(pmma.body).toHaveLength(1);
    await asAdmin(api().get(`${REFS}/${refId}`)).expect(200);
    await asAdmin(
      api().get(`${REFS}/123e4567-e89b-12d3-a456-426614174000`),
    ).expect(404);
  });

  it('edits minimum stock and code, and deactivates; the identity cannot change', async () => {
    const res = await asAdmin(api().patch(`${REFS}/${refId}`))
      .send({ minStock: 5, code: null })
      .expect(200);
    expect(res.body).toMatchObject({ minStock: 5, code: null });
    await asAdmin(api().patch(`${REFS}/${refId}`))
      .send({ active: false })
      .expect(200);
    const visible = await asAdmin(api().get(REFS)).expect(200);
    expect((visible.body as { id: string }[]).some((r) => r.id === refId)).toBe(
      false,
    );
    const all = await asAdmin(api().get(`${REFS}?includeInactive=true`)).expect(
      200,
    );
    expect((all.body as { id: string }[]).some((r) => r.id === refId)).toBe(
      true,
    );
    const unchanged = await asAdmin(api().patch(`${REFS}/${refId}`))
      .send({ diameter: 95 })
      .expect(200);
    expect(unchanged.body.name).toBe('98×18 A2');
  });

  it('has no DELETE', async () => {
    await asAdmin(api().delete(`${REFS}/${refId}`)).expect(404);
  });
});
