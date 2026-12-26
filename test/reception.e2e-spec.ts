import bcrypt from 'bcryptjs';
import type request from 'supertest';
import { PASSWORD, startE2eApp } from './helpers/e2e-app.js';

describe('Reception role (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let token: string;
  const api = () => e2e.api();
  const asReception = (req: request.Test) =>
    req.set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    e2e = await startE2eApp();
    await e2e.prisma.user.create({
      data: {
        email: 'reception@test.lab',
        name: 'Reception',
        role: 'RECEPTION',
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
    });
    token = (await e2e.login('reception@test.lab')).body.accessToken as string;
  });
  afterAll(() => e2e.close());

  it.each([
    '/api/orders',
    '/api/order-stages',
    '/api/clients',
    '/api/production/board',
    '/api/products',
    '/api/inventory/catalogs/colors',
  ])('reads %s', async (path) => {
    await asReception(api().get(path)).expect(200);
  });

  it.each([
    '/api/discs',
    '/api/inventory/stock',
    '/api/inventory/intakes',
    '/api/inventory/references',
    '/api/discrepancies',
    '/api/discrepancies/resolved',
    '/api/reprocesses',
    '/api/verification/overview',
    '/api/audit',
    '/api/users',
    '/api/production/history?date=2026-12-22',
    '/api/order-documents/pending',
  ])('does not reach %s', async (path) => {
    await asReception(api().get(path)).expect(403);
  });

  it('changes neither prices nor the inventory catalogs', async () => {
    await asReception(api().post('/api/products')).send({}).expect(403);
    await asReception(api().post('/api/inventory/catalogs/colors'))
      .send({ name: 'A1' })
      .expect(403);
  });

  it('adds and edits clients, but only Camila turns them off', async () => {
    const { body } = await asReception(api().post('/api/clients'))
      .send({ name: 'Dra. Nueva', type: 'DOCTOR' })
      .expect(201);
    const patch = (change: object) =>
      asReception(api().patch(`/api/clients/${body.id}`)).send(change);
    await patch({ phone: '300' }).expect(200);
    await patch({ active: false }).expect(403);
    await e2e
      .asAdmin(api().patch(`/api/clients/${body.id}`))
      .send({ active: false })
      .expect(200);
  });

  it('takes an order through its life, without the decisions that are only of Camila', async () => {
    const order = (
      await asReception(api().post('/api/orders'))
        .send({
          number: '70',
          client: 'Cliente Demo',
          area: 'LAB',
          procedures: [{ workType: 'Corona', pieces: 1 }],
        })
        .expect(201)
    ).body as { id: string; procedures: { id: string }[] };
    const url = `/api/orders/${order.id}`;
    const work = order.procedures[0]!.id;

    await asReception(api().put(`${url}/missing-info`))
      .send({ note: 'Falta el STL' })
      .expect(200);
    await asReception(api().delete(`${url}/missing-info`)).expect(200);
    await asReception(api().post(`/api/production/orders/${order.id}/cancel`))
      .send({ reason: 'El doctor desistió' })
      .expect(204);
    await asReception(api().post(`${url}/reopen`))
      .send({ note: 'Lo retomó' })
      .expect(200);

    await asReception(api().put(`${url}/area`))
      .send({ area: 'CLINIC' })
      .expect(403);
    await asReception(api().put(`${url}/procedures/${work}/authorization`))
      .send({ authorization: 'REJECTED' })
      .expect(403);
    await asReception(api().get(`${url}/verifications`)).expect(403);

    const move = (state: string, reason?: string) =>
      asReception(
        api().put(
          `/api/production/orders/${order.id}/procedures/${work}/state`,
        ),
      ).send({ state, reason });
    // Entrega como el laboratorio: solo lo que está Listo; y lo entregado lo reabre solo Camila.
    await move('DELIVERED').expect(422);
    await move('READY').expect(200);
    await move('DELIVERED').expect(200);
    await move('READY', 'Se entregó por error').expect(403);
  });
});
