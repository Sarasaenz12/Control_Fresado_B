import type request from 'supertest';
import { keysOf, startE2eApp } from './helpers/e2e-app.js';

const BASE = '/api/inventory/catalogs';

describe('Catalogs (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  const api = () => e2e.api();
  const asAdmin = (req: request.Test) => e2e.asAdmin(req);

  beforeAll(async () => {
    e2e = await startE2eApp();
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and to technicians (403)', async () => {
    await api().get(`${BASE}/brands`).expect(401);
    await api()
      .get(`${BASE}/brands`)
      .set('Authorization', `Bearer ${e2e.techToken}`)
      .expect(403);
  });

  it('creates an item and returns only id, name and active', async () => {
    const res = await asAdmin(api().post(`${BASE}/brands`))
      .send({ name: '  Aidite ' })
      .expect(201);
    expect(keysOf(res.body)).toEqual(['active', 'id', 'name']);
    expect(res.body).toMatchObject({ name: 'Aidite', active: true });
  });

  it('refuses a duplicate in the same list (409) but allows it in another', async () => {
    const dup = await asAdmin(api().post(`${BASE}/brands`))
      .send({ name: 'AIDITE' })
      .expect(409);
    expect(dup.body.code).toBe('CATALOG_ITEM_EXISTS');
    await asAdmin(api().post(`${BASE}/materials`))
      .send({ name: 'Aidite' })
      .expect(201);
  });

  it('stores colors in upper case', async () => {
    const res = await asAdmin(api().post(`${BASE}/colors`))
      .send({ name: 'a2' })
      .expect(201);
    expect(res.body.name).toBe('A2');
  });

  it('rejects an unknown list and an empty name (400)', async () => {
    await asAdmin(api().get(`${BASE}/shoes`)).expect(400);
    await asAdmin(api().post(`${BASE}/brands`))
      .send({ name: '   ' })
      .expect(400);
  });

  it('lists active items sorted, with suggestions by text', async () => {
    await asAdmin(api().post(`${BASE}/brands`))
      .send({ name: 'Amann Girrbach' })
      .expect(201);
    const all = await asAdmin(api().get(`${BASE}/brands`)).expect(200);
    expect((all.body as { name: string }[]).map((i) => i.name)).toEqual([
      'Aidite',
      'Amann Girrbach',
    ]);
    const some = await asAdmin(api().get(`${BASE}/brands?q=AM`)).expect(200);
    expect((some.body as { name: string }[]).map((i) => i.name)).toEqual([
      'Amann Girrbach',
    ]);
  });

  it('renames and deactivates; inactive items are hidden unless asked for', async () => {
    const created = await asAdmin(api().post(`${BASE}/disc-types`))
      .send({ name: 'Multicapa' })
      .expect(201);
    const id = created.body.id as string;
    await asAdmin(api().patch(`${BASE}/disc-types/${id}`))
      .send({ name: 'Multi capa' })
      .expect(200);
    await asAdmin(api().patch(`${BASE}/disc-types/${id}`))
      .send({ active: false })
      .expect(200);
    expect(
      (await asAdmin(api().get(`${BASE}/disc-types`)).expect(200)).body,
    ).toEqual([]);
    const withInactive = await asAdmin(
      api().get(`${BASE}/disc-types?includeInactive=true`),
    ).expect(200);
    expect(withInactive.body).toEqual([
      { id, name: 'Multi capa', active: false },
    ]);
  });

  it('answers 404 for an unknown item and has no DELETE', async () => {
    const missing = '123e4567-e89b-12d3-a456-426614174000';
    await asAdmin(api().patch(`${BASE}/brands/${missing}`))
      .send({ active: false })
      .expect(404);
    await asAdmin(api().delete(`${BASE}/brands/${missing}`)).expect(404);
  });

  it('suppliers work like the other lists: suggestions while typing, no duplicates by case or spacing', async () => {
    await asAdmin(api().post(`${BASE}/suppliers`))
      .send({ name: 'Dental Mayor' })
      .expect(201);
    await asAdmin(api().post(`${BASE}/suppliers`))
      .send({ name: 'Dentales del Norte' })
      .expect(201);
    await asAdmin(api().post(`${BASE}/suppliers`))
      .send({ name: '  DENTAL   mayor ' })
      .expect(409);
    const suggestions = await asAdmin(
      api().get(`${BASE}/suppliers?q=dental`),
    ).expect(200);
    expect((suggestions.body as { name: string }[]).map((i) => i.name)).toEqual(
      ['Dental Mayor', 'Dentales del Norte'],
    );
    const narrowed = await asAdmin(
      api().get(`${BASE}/suppliers?q=norte`),
    ).expect(200);
    expect(narrowed.body).toHaveLength(1);
  });
});
