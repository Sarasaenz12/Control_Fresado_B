import type request from 'supertest';
import { keysOf, startE2eApp } from './helpers/e2e-app.js';

const CLIENTS = '/api/clients';
const ORDERS = '/api/orders';
// Datos ficticios: sin clientes reales.
const doctor = {
  name: 'Dra. Prueba',
  type: 'DOCTOR',
  rethus: '1234567',
  email: 'Doctora@Prueba.test',
};

describe('Clients (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let id: string;
  const api = () => e2e.api();
  const asAdmin = (req: request.Test) => e2e.asAdmin(req);
  const order = (number: string, client: object) =>
    asAdmin(api().post(ORDERS)).send({
      number,
      area: 'LAB',
      procedures: [{ workType: 'Corona', pieces: 1 }],
      ...client,
    });

  beforeAll(async () => {
    e2e = await startE2eApp();
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and to the lab technician (403)', async () => {
    await api().get(CLIENTS).expect(401);
    await e2e.asTech(api().get(CLIENTS)).expect(403);
    await e2e.asTech(api().post(CLIENTS)).send(doctor).expect(403);
  });

  it('adds a client, with the optional data as null', async () => {
    const res = await asAdmin(api().post(CLIENTS)).send(doctor).expect(201);
    id = res.body.id as string;
    expect(keysOf(res.body)).toEqual([
      'active',
      'address',
      'code',
      'email',
      'id',
      'name',
      'phone',
      'rethus',
      'type',
    ]);
    expect(res.body).toMatchObject({
      email: 'doctora@prueba.test',
      address: null,
      phone: null,
      active: true,
    });
  });

  it('refuses a repeated email (409) and invalid data (400/422)', async () => {
    const add = (body: object) => asAdmin(api().post(CLIENTS)).send(body);
    const dup = await add({ ...doctor, name: 'Otra' }).expect(409);
    expect(dup.body.code).toBe('CLIENT_EMAIL_EXISTS');
    await add({ name: 'Sin tipo' }).expect(400);
    await add({ ...doctor, email: 'no-es-correo' }).expect(400);
    await add({
      name: 'T',
      type: 'DENTAL_TECHNICIAN',
      rethus: '1234567',
    }).expect(422);
    // Sin correo caben varios, y las altas al tiempo no repiten código.
    const pair = await Promise.all([
      add({ name: 'Uno', type: 'DENTAL_TECHNICIAN' }).expect(201),
      add({ name: 'Dos', type: 'DENTAL_TECHNICIAN' }).expect(201),
    ]);
    expect(pair.map((r) => r.body.code as string).sort()).toEqual([
      'CT001',
      'CT002',
    ]);
    const { body } = await asAdmin(api().get(CLIENTS)).expect(200);
    expect(body.map((c: { name: string }) => c.name)).toEqual([
      'Dos',
      'Dra. Prueba',
      'Uno',
    ]);
  });

  it('an order takes the name of the chosen client and keeps it if the record changes', async () => {
    const created = await order('501', { clientId: id }).expect(201);
    expect(created.body).toMatchObject({ client: 'Dra. Prueba', clientId: id });
    await asAdmin(api().patch(`${CLIENTS}/${id}`))
      .send({ name: 'Dra. Corregida' })
      .expect(200);
    const after = await asAdmin(
      api().get(`${ORDERS}/${created.body.id}`),
    ).expect(200);
    expect(after.body.client).toBe('Dra. Prueba');
  });

  it('an order needs exactly one: the client of the list or the written name', async () => {
    await order('502', {}).expect(400);
    await order('502', { clientId: id, client: 'Otra' }).expect(400);
    const written = await order('502', { client: 'Escrito' }).expect(201);
    expect(written.body.clientId).toBeNull();
  });

  it('refuses an unknown client (404) and one switched off (422), creating nothing', async () => {
    const missing = await order('503', {
      clientId: '00000000-0000-4000-8000-000000000000',
    }).expect(404);
    expect(missing.body.code).toBe('CLIENT_NOT_FOUND');
    await asAdmin(api().patch(`${CLIENTS}/${id}`))
      .send({ active: false })
      .expect(200);
    const off = await order('503', { clientId: id }).expect(422);
    expect(off.body.code).toBe('CLIENT_INACTIVE');
    expect(await e2e.prisma.order.count({ where: { number: '00503' } })).toBe(
      0,
    );
  });

  it('leaves the changes in the audit log', async () => {
    const { body } = await asAdmin(
      api().get(`/api/audit?entity=Client&entityId=${id}`),
    ).expect(200);
    expect(body.items.map((entry: { action: string }) => entry.action)).toEqual(
      ['CLIENT_UPDATED', 'CLIENT_UPDATED', 'CLIENT_CREATED'],
    );
  });

  it('joins an order that only had a name and lists the orders of a client by date', async () => {
    const loose = await order('900', { client: 'Nombre suelto' }).expect(201);
    const put = (clientId: string) =>
      asAdmin(api().put(`${ORDERS}/${loose.body.id}/client`)).send({
        clientId,
      });
    await e2e
      .asTech(api().put(`${ORDERS}/${loose.body.id}/client`))
      .send({ clientId: id })
      .expect(403);
    const other = await asAdmin(api().post(CLIENTS))
      .send({ name: 'Cliente Lista', type: 'DOCTOR' })
      .expect(201);
    const joined = await put(other.body.id as string).expect(200);
    expect(joined.body).toMatchObject({
      client: 'Nombre suelto',
      clientId: other.body.id,
    });
    await put(other.body.id as string).expect(422);

    const list = async (query: object) =>
      (
        await asAdmin(api().get(ORDERS))
          .query({ clientId: other.body.id, ...query })
          .expect(200)
      ).body.total as number;
    expect(await list({})).toBe(1);
    expect(await list({ to: '2020-01-01' })).toBe(0);
    expect(await list({ from: '2020-01-01' })).toBe(1);
    await asAdmin(api().get(ORDERS)).query({ from: 'ayer' }).expect(400);
    expect(
      await e2e.prisma.auditEntry.count({
        where: { action: 'ORDER_CLIENT_CHANGED', entityId: loose.body.id },
      }),
    ).toBe(1);
  });
});
