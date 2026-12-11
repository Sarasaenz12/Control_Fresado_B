import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cleanDatabase } from './helpers/database.js';

const PASSWORD = 'e2e-Password-1';
const BASE = '/api/inventory/catalogs';

describe('Catalogs (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let techToken: string;

  const api = () => request(app.getHttpServer());
  const asAdmin = (req: request.Test) =>
    req.set('Authorization', `Bearer ${adminToken}`);
  const login = (email: string) =>
    api().post('/api/auth/login').send({ email, password: PASSWORD });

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
      ],
    });
    adminToken = (await login('admin@test.lab')).body.accessToken as string;
    techToken = (await login('tech@test.lab')).body.accessToken as string;
  });

  afterAll(async () => {
    await cleanDatabase(prisma);
    await app.close();
  });

  it('is closed to anonymous (401) and to technicians (403)', async () => {
    await api().get(`${BASE}/brands`).expect(401);
    await api()
      .get(`${BASE}/brands`)
      .set('Authorization', `Bearer ${techToken}`)
      .expect(403);
  });

  it('creates an item and returns only id, name and active', async () => {
    const res = await asAdmin(api().post(`${BASE}/brands`))
      .send({ name: '  Aidite ' })
      .expect(201);
    expect(Object.keys(res.body).sort()).toEqual(['active', 'id', 'name']);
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
});
