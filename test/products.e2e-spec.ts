import type request from 'supertest';
import { keysOf, startE2eApp } from './helpers/e2e-app.js';

const PRODUCTS = '/api/products';
const png = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
]);
const crown = {
  category: 'CROWN',
  material: 'Zirconio',
  aestheticLevel: 4,
  versions: {
    DOCTOR: { name: 'Corona de prueba', price: 255000 },
    DENTAL_TECHNICIAN: { name: 'Corona base* de prueba', price: 165000 },
    PUBLIC: { name: 'Corona de prueba' },
  },
};

describe('Products (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let id: string;
  const api = () => e2e.api();
  const asAdmin = (req: request.Test) => e2e.asAdmin(req);

  beforeAll(async () => {
    e2e = await startE2eApp();
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and to the lab technician (403), who never sees prices', async () => {
    await api().get(PRODUCTS).expect(401);
    await e2e.asTech(api().get(PRODUCTS)).expect(403);
    await e2e.asTech(api().post(PRODUCTS)).send(crown).expect(403);
  });

  it('creates a product with one version per audience; the public one carries no price', async () => {
    const res = await asAdmin(api().post(PRODUCTS)).send(crown).expect(201);
    id = res.body.id as string;
    expect(res.body.aestheticLevel).toBe(4);
    expect(keysOf(res.body)).toEqual([
      'aestheticLevel',
      'category',
      'hasPhoto',
      'id',
      'material',
      'position',
      'questions',
      'versions',
    ]);
    expect(res.body.versions.DOCTOR).toEqual({
      name: 'Corona de prueba',
      summary: '',
      description: '',
      note: null,
      facts: [],
      active: true,
      price: 255000,
      quoteOnly: false,
    });
    expect(keysOf(res.body.versions.PUBLIC)).toEqual([
      'active',
      'description',
      'facts',
      'name',
      'note',
      'summary',
    ]);
  });

  it('refuses a repeated name for the same audience (409) without leaving half a product', async () => {
    const dup = await asAdmin(api().post(PRODUCTS))
      .send({
        category: 'CROWN',
        versions: {
          DOCTOR: { name: 'Otra corona', price: 1000 },
          DENTAL_TECHNICIAN: { name: 'CORONA BASE*  de prueba', price: 1000 },
        },
      })
      .expect(409);
    expect(dup.body.code).toBe('PRODUCT_NAME_EXISTS');
    const list = await asAdmin(api().get(PRODUCTS)).expect(200);
    expect(list.body).toHaveLength(1);
  });

  it('refuses a forgotten price (422), a public price (422) and an impossible one (400)', async () => {
    const save = (audience: string, price?: number) =>
      asAdmin(api().put(`${PRODUCTS}/${id}/versions/${audience}`)).send({
        name: 'Corona de prueba',
        price,
      });
    expect((await save('doctor').expect(422)).body.code).toBe(
      'PRODUCT_PRICE_REQUIRED',
    );
    expect((await save('public', 1000).expect(422)).body.code).toBe(
      'PRODUCT_PRICE_NOT_ALLOWED',
    );
    await save('doctor', 0).expect(400);
    await save('doctor', 1000.5).expect(400);
    await save('edgar', 1000).expect(400);
  });

  it('keeps who changed each price, when, and before and after, only for that audience', async () => {
    const save = (price: number | null) =>
      asAdmin(api().put(`${PRODUCTS}/${id}/versions/doctor`))
        .send({ name: 'Corona de prueba', price })
        .expect(200);
    await save(270000);
    await save(270000); // guardar lo mismo no ensucia el historial
    const res = await save(null);
    expect(res.body.versions.DOCTOR).toMatchObject({
      price: null,
      quoteOnly: true,
    });
    expect(res.body.versions.DENTAL_TECHNICIAN.price).toBe(165000);

    const history = await e2e.prisma.auditEntry.findMany({
      where: { entityId: id, action: 'PRODUCT_PRICE_CHANGED' },
      orderBy: { occurredAt: 'asc' },
      include: { actor: true },
    });
    const doctor = history.filter(
      (h) => (h.after as { audience: string }).audience === 'DOCTOR',
    );
    expect(doctor.map((h) => [h.before, h.after, h.actor?.name])).toEqual([
      [null, { audience: 'DOCTOR', price: 255000 }, 'Admin'],
      [
        { audience: 'DOCTOR', price: 255000 },
        { audience: 'DOCTOR', price: 270000 },
        'Admin',
      ],
      [
        { audience: 'DOCTOR', price: 270000 },
        { audience: 'DOCTOR', price: null },
        'Admin',
      ],
    ]);
  });

  it('changes the category, material and stars, and answers 404 for an unknown product', async () => {
    const res = await asAdmin(api().patch(`${PRODUCTS}/${id}`))
      .send({ material: 'Disilicato' })
      .expect(200);
    expect(res.body).toMatchObject({
      category: 'CROWN',
      material: 'Disilicato',
    });
    const questions = (value: string) =>
      asAdmin(api().patch(`${PRODUCTS}/${id}`)).send({ questions: value });
    expect((await questions('TOOTH').expect(200)).body.questions).toBe('TOOTH');
    await questions('OTRA').expect(400);

    const level = (aestheticLevel: number | null) =>
      asAdmin(api().patch(`${PRODUCTS}/${id}`)).send({ aestheticLevel });
    expect((await level(5).expect(200)).body.aestheticLevel).toBe(5);
    expect((await level(null).expect(200)).body.aestheticLevel).toBeNull();
    await level(0).expect(400);
    await level(6).expect(400);
    const missing = '00000000-0000-4000-8000-000000000000';
    await asAdmin(api().get(`${PRODUCTS}/${missing}`)).expect(404);
  });

  it('stores, serves and removes the photo; only images', async () => {
    const url = `${PRODUCTS}/${id}/photo`;
    await asAdmin(api().put(url))
      .attach('file', Buffer.from('%PDF-1.7'), { filename: 'a.png' })
      .expect(422);
    await asAdmin(api().put(url))
      .attach('file', png, { filename: 'a.png' })
      .expect(204);
    const photo = await asAdmin(api().get(url)).expect(200);
    expect(photo.headers['content-type']).toBe('image/png');
    expect(photo.body).toEqual(png);
    await e2e.asTech(api().get(url)).expect(403);
    await asAdmin(api().delete(url)).expect(204);
    await asAdmin(api().get(url)).expect(404);
  });
});
