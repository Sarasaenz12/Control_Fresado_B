import type request from 'supertest';
import { keysOf, startE2eApp } from './helpers/e2e-app.js';

describe('Users admin (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  const api = () => e2e.api();
  const asAdmin = (req: request.Test) => e2e.asAdmin(req);
  const login = (email: string, password: string) => e2e.login(email, password);

  beforeAll(async () => {
    e2e = await startE2eApp();
  });
  afterAll(() => e2e.close());

  describe('access control', () => {
    it('is closed to anonymous (401) and to technicians (403)', async () => {
      await api().get('/api/users').expect(401);
      await api()
        .get('/api/users')
        .set('Authorization', `Bearer ${e2e.techToken}`)
        .expect(403);
      await api()
        .post('/api/users')
        .set('Authorization', `Bearer ${e2e.techToken}`)
        .send({
          email: 'x@test.lab',
          name: 'X',
          role: 'ADMIN',
          password: 'long-enough-pass',
        })
        .expect(403);
    });
  });

  describe('create, read, update', () => {
    let createdId: string;

    it('creates a user and never returns the password or its hash', async () => {
      const res = await asAdmin(api().post('/api/users'))
        .send({
          email: 'New@Test.lab',
          name: 'Nueva',
          role: 'TECHNICIAN',
          password: 'long-enough-pass',
        })
        .expect(201);
      expect(res.body).toMatchObject({
        email: 'new@test.lab',
        name: 'Nueva',
        role: 'TECHNICIAN',
        active: true,
      });
      expect(JSON.stringify(res.body)).not.toMatch(/password/i);
      expect(keysOf(res.body)).toEqual([
        'active',
        'email',
        'id',
        'name',
        'role',
      ]);
      createdId = res.body.id as string;
    });

    it('lets the new user log in with the password it was created with', async () => {
      await login('new@test.lab', 'long-enough-pass').expect(200);
    });

    it('rejects a repeated email (409), a weak password and bad data (400)', async () => {
      const dup = await asAdmin(api().post('/api/users'))
        .send({
          email: 'new@test.lab',
          name: 'Otra',
          role: 'ADMIN',
          password: 'long-enough-pass',
        })
        .expect(409);
      expect(dup.body.code).toBe('EMAIL_TAKEN');
      await asAdmin(api().post('/api/users'))
        .send({
          email: 'weak@test.lab',
          name: 'Débil',
          role: 'ADMIN',
          password: 'short',
        })
        .expect(400);
      await asAdmin(api().post('/api/users'))
        .send({
          email: 'bad@test.lab',
          name: 'Mal',
          role: 'ROOT',
          password: 'long-enough-pass',
        })
        .expect(400);
    });

    it('lists and fetches users', async () => {
      const list = await asAdmin(api().get('/api/users')).expect(200);
      expect((list.body as { email: string }[]).map((u) => u.email)).toEqual(
        expect.arrayContaining(['admin@test.lab', 'new@test.lab']),
      );
      await asAdmin(api().get(`/api/users/${createdId}`)).expect(200);
      await asAdmin(api().get('/api/users/not-a-uuid')).expect(400);
      await asAdmin(
        api().get('/api/users/123e4567-e89b-12d3-a456-426614174000'),
      ).expect(404);
    });

    it('edits name and role', async () => {
      const res = await asAdmin(api().patch(`/api/users/${createdId}`))
        .send({ name: 'Nueva R.' })
        .expect(200);
      expect(res.body.name).toBe('Nueva R.');
      await asAdmin(api().patch(`/api/users/${createdId}`))
        .send({ role: 'MASTER' })
        .expect(400);
    });

    it('changes the password: the old one stops working and the new one works', async () => {
      await asAdmin(api().put(`/api/users/${createdId}/password`))
        .send({ password: 'another-long-password' })
        .expect(204);
      await login('new@test.lab', 'long-enough-pass').expect(401);
      await login('new@test.lab', 'another-long-password').expect(200);
    });

    it('deactivates (never deletes): the user can no longer log in but stays listed', async () => {
      await asAdmin(api().patch(`/api/users/${createdId}`))
        .send({ active: false })
        .expect(200);
      await login('new@test.lab', 'another-long-password').expect(401);
      const list = await asAdmin(api().get('/api/users')).expect(200);
      expect(
        (list.body as { email: string }[]).some(
          (u) => u.email === 'new@test.lab',
        ),
      ).toBe(true);
      await asAdmin(api().delete(`/api/users/${createdId}`)).expect(404); // no hay DELETE
    });
  });

  it('refuses to deactivate the only active admin (422 LAST_ADMIN)', async () => {
    const admin = await e2e.prisma.user.findUniqueOrThrow({
      where: { email: 'admin@test.lab' },
    });
    const res = await asAdmin(api().patch(`/api/users/${admin.id}`))
      .send({ active: false })
      .expect(422);
    expect(res.body.code).toBe('LAST_ADMIN');
  });
});
