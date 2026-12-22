import type request from 'supertest';
import { startE2eApp } from './helpers/e2e-app.js';

const AUTH = '/api/portal/auth';
const ME = '/api/portal/me';
const COOKIE = 'client_refresh_token';
// Datos ficticios: sin clientes reales.
const doctor = {
  email: 'Doctora@Prueba.test',
  password: 'una-clave-larga',
  name: 'Dra. Prueba',
  rethus: '1234567',
  acceptsDataPolicy: true,
};

describe('Client accounts (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let accessToken: string;
  let cookie: string;
  const api = () => e2e.api();
  const bearer = (req: request.Test, token: string) =>
    req.set('Authorization', `Bearer ${token}`);
  const cookieOf = (res: request.Response) =>
    (res.headers['set-cookie'] as unknown as string[])[0]!;

  beforeAll(async () => {
    e2e = await startE2eApp();
  });
  afterAll(() => e2e.close());

  it('needs the data policy accepted and a long password', async () => {
    const post = (body: object) => api().post(`${AUTH}/register`).send(body);
    await post({ ...doctor, acceptsDataPolicy: false }).expect(400);
    await post({ ...doctor, password: 'corta' }).expect(400);
  });

  it('registers, signs in at once and never returns the password', async () => {
    const res = await api().post(`${AUTH}/register`).send(doctor).expect(201);
    expect(res.body.client).toEqual({
      email: 'doctora@prueba.test',
      emailVerified: false,
      name: 'Dra. Prueba',
      type: 'DOCTOR',
      rethus: '1234567',
      clinic: null,
      phone: null,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/hash|clave|refresh/i);
    accessToken = res.body.accessToken as string;
    cookie = cookieOf(res);
    expect(cookie).toMatch(new RegExp(`^${COOKIE}=`));
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/portal\/auth/);
    await api().post(`${AUTH}/register`).send(doctor).expect(409);
  });

  it('shows Camila the new client in her list', async () => {
    const res = await e2e.asAdmin(api().get('/api/clients')).expect(200);
    expect(res.body).toMatchObject([{ email: 'doctora@prueba.test' }]);
  });

  it('reads the profile only with a client session', async () => {
    const res = await bearer(api().get(ME), accessToken).expect(200);
    expect(res.body.name).toBe('Dra. Prueba');
    await api().get(ME).expect(401);
    await bearer(api().get(ME), e2e.adminToken).expect(401);
  });

  it('never lets a client into the workers app', async () => {
    const routes = [
      '/api/clients',
      '/api/orders',
      '/api/products',
      '/api/production/board',
      '/api/users',
      '/api/audit',
    ];
    for (const route of routes)
      await bearer(api().get(route), accessToken).expect(401);
    // Ni con su cuenta en la entrada del aplicativo, ni con su cookie.
    await e2e.login(doctor.email, doctor.password).expect(401);
    const asWorker = cookie.split(';')[0]!.replace(COOKIE, 'refresh_token');
    await api().post('/api/auth/refresh').set('Cookie', asWorker).expect(401);
  });

  it('never lets a worker into the catalog', async () => {
    await api()
      .post(`${AUTH}/login`)
      .send({ email: 'admin@test.lab', password: 'e2e-Password-1' })
      .expect(401);
    const worker = cookieOf(await e2e.login('admin@test.lab'));
    const asClient = worker.split(';')[0]!.replace('refresh_token', COOKIE);
    await api().post(`${AUTH}/refresh`).set('Cookie', asClient).expect(401);
  });

  it('signs in, renews and signs out', async () => {
    const login = await api()
      .post(`${AUTH}/login`)
      .send({ email: doctor.email, password: doctor.password })
      .expect(200);
    const session = cookieOf(login).split(';')[0]!;
    const refresh = () => api().post(`${AUTH}/refresh`).set('Cookie', session);
    expect((await refresh().expect(200)).body.client.name).toBe('Dra. Prueba');
    await refresh().set('Origin', 'https://otro.test').expect(403);
    await api().post(`${AUTH}/logout`).set('Cookie', session).expect(204);
    await refresh().expect(401);
  });

  it('keeps the account apart from an existing record with that email', async () => {
    await e2e
      .asAdmin(api().post('/api/clients'))
      .send({ name: 'Ficha', type: 'DOCTOR', phone: '999', email: 'f@p.test' })
      .expect(201);
    const res = await api()
      .post(`${AUTH}/register`)
      .send({ ...doctor, email: 'f@p.test', name: 'Otra' })
      .expect(201);
    expect(res.body.client).toMatchObject({ name: 'Otra', phone: null });
    const list = await e2e.asAdmin(api().get('/api/clients'));
    expect(list.body).toHaveLength(2);
  });
});
