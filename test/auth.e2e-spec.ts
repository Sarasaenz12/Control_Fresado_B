import { randomUUID } from 'node:crypto';
import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cleanDatabase } from './helpers/database.js';

const PASSWORD = 'e2e-Password-1';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    Logger.overrideLogger(false);
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await cleanDatabase(prisma);
    const passwordHash = await bcrypt.hash(PASSWORD, 4);
    await prisma.user.createMany({
      data: [
        { email: 'admin@test.lab', name: 'Admin', role: 'ADMIN', passwordHash },
        {
          email: 'tech@test.lab',
          name: 'Tech',
          role: 'TECHNICIAN',
          passwordHash,
        },
        {
          email: 'off@test.lab',
          name: 'Off',
          role: 'TECHNICIAN',
          passwordHash,
          active: false,
        },
        {
          email: 'locked@test.lab',
          name: 'Locked',
          role: 'TECHNICIAN',
          passwordHash,
        },
      ],
    });
  });

  afterAll(async () => {
    await cleanDatabase(prisma);
    await app.close();
  });

  const login = (email: string, password = PASSWORD) =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password });

  describe('POST /api/auth/login', () => {
    it('returns the user and an access token, and sets the refresh cookie', async () => {
      const res = await login('admin@test.lab').expect(200);
      expect(res.body.user).toMatchObject({
        email: 'admin@test.lab',
        role: 'ADMIN',
      });
      expect(typeof res.body.accessToken).toBe('string');
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|refreshToken/);

      const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
      expect(cookie).toMatch(/^refresh_token=/);
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Strict/i);
      expect(cookie).toMatch(/Path=\/api\/auth/);
    });

    it('rejects a wrong password and an inactive user with the same error', async () => {
      const wrong = await login('admin@test.lab', 'bad-password').expect(401);
      const inactive = await login('off@test.lab').expect(401);
      expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
      expect(inactive.body.code).toBe('INVALID_CREDENTIALS');
      expect(wrong.body.message).toBe(inactive.body.message);
    });

    it('rejects a malformed body with 400', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'not-an-email' })
        .expect(400);
      expect(res.body.code).toBe('VALIDATION');
    });

    it('locks an email after repeated failures (429) even for the right password', async () => {
      for (let i = 0; i < 5; i++)
        await login('locked@test.lab', 'bad').expect(401);
      const res = await login('locked@test.lab').expect(429);
      expect(res.body).toMatchObject({ code: 'TOO_MANY_ATTEMPTS' });
      expect(res.body.details.retryAfterSeconds).toBeGreaterThan(0);
    });
  });

  describe('POST /api/auth/refresh', () => {
    it('issues a new access token and rotates the cookie', async () => {
      const first = await login('tech@test.lab').expect(200);
      const res = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Cookie', first.headers['set-cookie'] as unknown as string[])
        .expect(200);
      expect(res.body.user).toMatchObject({
        email: 'tech@test.lab',
        role: 'TECHNICIAN',
      });
      expect(typeof res.body.accessToken).toBe('string');
      expect((res.headers['set-cookie'] as unknown as string[])[0]).toMatch(
        /^refresh_token=/,
      );
    });

    it('answers 401 without the cookie or with a bad one', async () => {
      await request(app.getHttpServer()).post('/api/auth/refresh').expect(401);
      await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Cookie', 'refresh_token=garbage')
        .expect(401);
    });

    it('logout revokes the session on the server: the stolen cookie stops working', async () => {
      const first = await login('tech@test.lab').expect(200);
      const cookie = first.headers['set-cookie'] as unknown as string[];
      await request(app.getHttpServer())
        .post('/api/auth/logout')
        .set('Cookie', cookie)
        .expect(204);
      await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Cookie', cookie)
        .expect(401);
    });

    it('deactivating and reactivating a user does not bring old sessions back', async () => {
      const adminToken = (await login('admin@test.lab')).body
        .accessToken as string;
      const first = await login('tech@test.lab').expect(200);
      const user = await prisma.user.findUniqueOrThrow({
        where: { email: 'tech@test.lab' },
      });
      for (const active of [false, true]) {
        await request(app.getHttpServer())
          .patch(`/api/users/${user.id}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ active })
          .expect(200);
      }
      await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Cookie', first.headers['set-cookie'] as unknown as string[])
        .expect(401);
    });

    it('a password change closes every session of that user', async () => {
      const adminToken = (await login('admin@test.lab')).body
        .accessToken as string;
      const first = await login('tech@test.lab').expect(200);
      const second = await login('tech@test.lab').expect(200);
      const user = await prisma.user.findUniqueOrThrow({
        where: { email: 'tech@test.lab' },
      });
      await request(app.getHttpServer())
        .put(`/api/users/${user.id}/password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ password: `Nueva-${randomUUID()}` })
        .expect(204);
      for (const session of [first, second]) {
        await request(app.getHttpServer())
          .post('/api/auth/refresh')
          .set('Cookie', session.headers['set-cookie'] as unknown as string[])
          .expect(401);
      }
      // restaura la clave original para el resto de las pruebas
      await request(app.getHttpServer())
        .put(`/api/users/${user.id}/password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ password: PASSWORD })
        .expect(204);
    });

    it('answers 401 once the user has been deactivated', async () => {
      const first = await login('tech@test.lab').expect(200);
      await prisma.user.update({
        where: { email: 'tech@test.lab' },
        data: { active: false },
      });
      await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Cookie', first.headers['set-cookie'] as unknown as string[])
        .expect(401);
      await prisma.user.update({
        where: { email: 'tech@test.lab' },
        data: { active: true },
      });
    });
  });

  describe('POST /api/auth/logout', () => {
    it('clears the refresh cookie', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/logout')
        .expect(204);
      const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
      expect(cookie).toMatch(/^refresh_token=;/);
      expect(cookie).toMatch(/Expires=Thu, 01 Jan 1970/);
    });
  });
});
