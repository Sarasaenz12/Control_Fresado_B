import type request from 'supertest';
import { Mailer } from '../src/common/mail/mailer.js';
import { RecordingMailer } from '../src/common/mail/testing/recording-mailer.js';
import { PASSWORD, startE2eApp } from './helpers/e2e-app.js';

const AUTH = '/api/portal/auth';
const ME = '/api/portal/me';
const COOKIE = 'client_refresh_token';
// Datos ficticios: sin clientes reales.
const doctor = {
  email: 'Doctora@Prueba.test',
  password: PASSWORD,
  name: 'Dra. Prueba',
  type: 'DOCTOR',
  rethus: '1234567',
  phone: '300 000 0000',
  address: 'Calle 1 # 2-3',
  acceptsDataPolicy: true,
};

describe('Client accounts (e2e)', () => {
  const mailer = new RecordingMailer();
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let accessToken: string;
  let cookie: string;
  const api = () => e2e.api();
  const bearer = (req: request.Test, token: string) =>
    req.set('Authorization', `Bearer ${token}`);
  const cookieOf = (res: request.Response) =>
    (res.headers['set-cookie'] as unknown as string[])[0]!;

  beforeAll(async () => {
    e2e = await startE2eApp([], (builder) =>
      builder.overrideProvider(Mailer).useValue(mailer),
    );
  });
  afterAll(() => e2e.close());

  it('needs the data policy accepted and a long password', async () => {
    const post = (body: object) => api().post(`${AUTH}/register`).send(body);
    await post({ ...doctor, acceptsDataPolicy: false }).expect(400);
    await post({ ...doctor, password: 'corta' }).expect(400);
    await post({ ...doctor, phone: '' }).expect(400);
    await post({ ...doctor, address: ' ' }).expect(400);
    await post({ ...doctor, rethus: null }).expect(422);
  });

  it('registers, signs in at once and never returns the password', async () => {
    const res = await api().post(`${AUTH}/register`).send(doctor).expect(201);
    expect(res.body.client).toEqual({
      email: 'doctora@prueba.test',
      emailVerified: false,
      name: 'Dra. Prueba',
      type: 'DOCTOR',
      rethus: '1234567',
      address: 'Calle 1 # 2-3',
      phone: '300 000 0000',
    });
    expect(JSON.stringify(res.body)).not.toMatch(/hash|password|refresh/i);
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
      .send({ email: 'admin@test.lab', password: PASSWORD })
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

  it('keeps the session of a client for 90 days', async () => {
    const res = await api()
      .post(`${AUTH}/login`)
      .send({ email: doctor.email, password: doctor.password });
    expect(cookieOf(res)).toMatch(/Max-Age=7776000/);
  });

  it('changes the contact data, never the type nor the ReTHUS', async () => {
    const change = { name: 'Dra. Nueva', address: 'Demo', phone: '301' };
    const res = await bearer(api().patch(ME), accessToken)
      .send({ ...change, type: 'DENTAL_TECHNICIAN', rethus: null })
      .expect(200);
    expect(res.body).toMatchObject({
      ...change,
      type: 'DOCTOR',
      rethus: '1234567',
    });
    const list = await e2e.asAdmin(api().get('/api/clients'));
    expect(list.body).toMatchObject([change]);
    await bearer(api().patch(ME), accessToken)
      .send({ ...change, phone: '' })
      .expect(400);
  });

  it('confirms the email with the link, once and only with its own session', async () => {
    const [mail] = mailer.sent;
    expect(mail).toMatchObject({ to: 'doctora@prueba.test' });
    const token = mailer.lastToken();
    const confirm = () => api().post(`${ME}/confirm-email`).send({ token });
    await confirm().expect(401);
    await bearer(api().post(`${ME}/confirm-email`), accessToken)
      .send({ token: 'x'.repeat(43) })
      .expect(422);
    await bearer(confirm(), accessToken).expect(204);
    await bearer(confirm(), accessToken).expect(204); // abrirlo dos veces no es un error
    const me = await bearer(api().get(ME), accessToken);
    expect(me.body.emailVerified).toBe(true);
  });

  it('changes a forgotten password, once, and closes the open sessions', async () => {
    const login = (password: string) =>
      api().post(`${AUTH}/login`).send({ email: doctor.email, password });
    const session = cookieOf(await login(PASSWORD)).split(';')[0]!;
    const forgot = (email: string) =>
      api().post(`${AUTH}/forgot-password`).send({ email }).expect(204);
    const before = mailer.sent.length;
    await forgot('nadie@prueba.test');
    await forgot(doctor.email);
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(before + 1));
    const reset = () =>
      api()
        .post(`${AUTH}/reset-password`)
        .send({ token: mailer.lastToken(), password: `${PASSWORD}-nueva` });
    await reset().expect(204);
    await reset().expect(422);
    await login(PASSWORD).expect(401);
    await login(`${PASSWORD}-nueva`).expect(200);
    await api().post(`${AUTH}/refresh`).set('Cookie', session).expect(401);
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
    expect(res.body.client).toMatchObject({
      name: 'Otra',
      address: 'Calle 1 # 2-3',
      phone: '300 000 0000',
    });
    const list = await e2e.asAdmin(api().get('/api/clients'));
    expect(list.body).toHaveLength(2);

    // Al confirmar que el correo es suyo pasa a su ficha, sin perder lo que Camila tenía.
    const token = res.body.accessToken as string;
    await vi.waitFor(() => expect(mailer.sent.at(-1)!.to).toBe('f@p.test'));
    await bearer(api().post(`${ME}/confirm-email`), token)
      .send({ token: mailer.lastToken() })
      .expect(204);
    const me = await bearer(api().get(ME), token);
    expect(me.body).toMatchObject({
      name: 'Ficha',
      phone: '999',
      rethus: '1234567',
      emailVerified: true,
    });
  });
});
