import { PASSWORD, startE2eApp } from './helpers/e2e-app.js';

const PORTAL = '/api/portal';
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
// Datos ficticios: sin clientes reales.
const crown = {
  category: 'CROWN',
  aestheticLevel: 4,
  versions: {
    DOCTOR: { name: 'Corona doctor', price: 255000 },
    DENTAL_TECHNICIAN: { name: 'Corona técnico', price: null },
    PUBLIC: { name: 'Corona pacientes' },
  },
};
const veneer = {
  category: 'VENEER',
  versions: {
    PUBLIC: { name: 'Carilla', summary: 'Para tu sonrisa' },
  },
};
const switchedOff = {
  category: 'CROWN',
  versions: { PUBLIC: { name: 'Ya no se ofrece', active: false } },
};

describe('Client catalog (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let crownId: string;
  let offId: string;
  const api = () => e2e.api();

  /** Crea la cuenta de un cliente y devuelve su token. */
  const register = async (type: string) => {
    const res = await api()
      .post(`${PORTAL}/auth/register`)
      .send({
        email: `${type.toLowerCase()}@prueba.test`,
        password: PASSWORD,
        name: 'Cliente Prueba',
        type,
        rethus: type === 'DOCTOR' ? '1234567' : null,
        phone: '300 000 0000',
        address: 'Calle 1 # 2-3',
        acceptsDataPolicy: true,
      })
      .expect(201);
    return res.body.accessToken as string;
  };
  const productsOf = async (token: string) =>
    (
      await api()
        .get(`${PORTAL}/me/products`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200)
    ).body as object[];

  beforeAll(async () => {
    e2e = await startE2eApp();
    const create = async (product: object) => {
      const res = await e2e
        .asAdmin(api().post('/api/products'))
        .send(product)
        .expect(201);
      const id = res.body.id as string;
      await e2e
        .asAdmin(api().put(`/api/products/${id}/photo`))
        .attach('file', png, 'foto.png')
        .expect(204);
      return id;
    };
    crownId = await create(crown);
    await create(veneer);
    offId = await create(switchedOff);
  });
  afterAll(() => e2e.close());

  it('shows a visitor the products and nothing about prices', async () => {
    const res = await api().get(`${PORTAL}/products`).expect(200);
    expect(res.body).toMatchObject([
      { name: 'Carilla', summary: 'Para tu sonrisa' },
      { id: crownId, name: 'Corona pacientes' },
    ]);
    expect(res.text).not.toMatch(/price|quote|255000/i);
  });

  it('gives prices only to a client session, never to a worker one', async () => {
    await api().get(`${PORTAL}/me/products`).expect(401);
    await e2e.asAdmin(api().get(`${PORTAL}/me/products`)).expect(401);
  });

  it('gives each client the price of their own list', async () => {
    expect(await productsOf(await register('DOCTOR'))).toMatchObject([
      { name: 'Corona doctor', price: 255000, quoteOnly: false },
    ]);
    const technician = await productsOf(await register('DENTAL_TECHNICIAN'));
    expect(technician).toMatchObject([
      { name: 'Corona técnico', price: null, quoteOnly: true },
    ]);
    expect(JSON.stringify(technician)).not.toContain('255000');
  });

  it('serves the photo to the catalog page, only of what is offered', async () => {
    const res = await api()
      .get(`${PORTAL}/products/${crownId}/photo`)
      .expect(200);
    expect(res.body).toEqual(png);
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    await api().get(`${PORTAL}/products/${offId}/photo`).expect(404);
    await api().get(`${PORTAL}/products/no-es-un-id/photo`).expect(400);
  });
});
