import { Controller, Get, INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { Public, Roles } from '../src/common/security/access-control.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cleanDatabase } from './helpers/database.js';

const PASSWORD = 'e2e-Password-1';

/** Rutas de ejemplo que representan cada tipo de endpoint del sistema. */
@Controller('matrix')
class MatrixController {
  @Get('public')
  @Public()
  open() {
    return { ok: true };
  }

  @Get('shared') // p. ej. «mis discos» de Edgar
  @Roles('ADMIN', 'TECHNICIAN')
  shared() {
    return { ok: true };
  }

  @Get('admin') // p. ej. inventario, reportes, configuración
  @Roles('ADMIN')
  admin() {
    return { ok: true };
  }

  @Get('default') // sin @Roles: nace cerrada, solo ADMIN
  closedByDefault() {
    return { ok: true };
  }
}

describe('Roles matrix (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tokens: Record<'ADMIN' | 'TECHNICIAN', string> = {
    ADMIN: '',
    TECHNICIAN: '',
  };

  beforeAll(async () => {
    Logger.overrideLogger(false);
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [MatrixController],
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
    for (const [role, email] of [
      ['ADMIN', 'admin@test.lab'],
      ['TECHNICIAN', 'tech@test.lab'],
    ] as const) {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email, password: PASSWORD });
      tokens[role] = res.body.accessToken as string;
    }
  });

  afterAll(async () => {
    await cleanDatabase(prisma);
    await app.close();
  });

  const get = (path: string, token?: string) => {
    const req = request(app.getHttpServer()).get(`/api/matrix/${path}`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  // [ruta, anónimo, ADMIN, TECHNICIAN]
  it.each([
    ['public', 200, 200, 200],
    ['shared', 401, 200, 200],
    ['admin', 401, 200, 403],
    ['default', 401, 200, 403],
  ])(
    'GET /%s → anonymous %i, ADMIN %i, TECHNICIAN %i',
    async (path, anon, admin, tech) => {
      await get(path).expect(anon);
      await get(path, tokens.ADMIN).expect(admin);
      await get(path, tokens.TECHNICIAN).expect(tech);
    },
  );

  it('the 403 and 401 use the unified error format', async () => {
    const forbidden = await get('admin', tokens.TECHNICIAN).expect(403);
    expect(forbidden.body).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    const unauthenticated = await get('admin').expect(401);
    expect(unauthenticated.body).toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
  });

  it('rejects a garbage token and a refresh token used as access token', async () => {
    await get('shared', 'garbage').expect(401);
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'admin@test.lab', password: PASSWORD });
    const cookie = (login.headers['set-cookie'] as unknown as string[])[0];
    const refreshToken = /refresh_token=([^;]+)/.exec(cookie)![1];
    await get('shared', refreshToken).expect(401);
  });

  it('keeps health and the auth endpoints open', async () => {
    await request(app.getHttpServer()).get('/api/health').expect(200);
    await request(app.getHttpServer()).get('/api/health/ready').expect(200);
    await request(app.getHttpServer()).post('/api/auth/logout').expect(204);
  });
});
