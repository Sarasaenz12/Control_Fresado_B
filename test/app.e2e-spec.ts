import { randomBytes } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  INestApplication,
  Logger,
  Post,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { z } from 'zod';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import {
  Conflict,
  NotFound,
  BusinessRuleViolation,
} from '../src/common/errors/domain-error.js';
import { Public } from '../src/common/security/access-control.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cleanDatabase } from './helpers/database.js';
import { keysOf } from './helpers/e2e-app.js';

const inputSchema = z.object({
  number: z.coerce.number().int().positive(),
  reason: z.string().min(3),
});

/** Controlador solo de pruebas: ejercita el filtro de errores y la validación sin depender de módulos de negocio. */
@Public()
@Controller('test')
class TestController {
  @Get('conflict')
  conflict() {
    throw new Conflict('Número repetido', 'DUPLICATE_NUMBER', {
      number: '#228',
    });
  }
  @Get('not-found')
  notFound() {
    throw new NotFound('No existe');
  }
  @Get('rule')
  rule() {
    throw new BusinessRuleViolation('No permitido');
  }
  @Get('explode')
  explode() {
    throw new Error('detalle interno secreto');
  }
  @Post('validate')
  validate(@Body({ schema: inputSchema }) body: z.infer<typeof inputSchema>) {
    return body;
  }
}

describe('API (e2e, with the test database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    Logger.overrideLogger(false);
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await cleanDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('health', () => {
    it('GET /api/health answers ok', async () => {
      await request(app.getHttpServer())
        .get('/api/health')
        .expect(200, { status: 'ok' });
    });

    it('GET /api/health/ready confirms the database', async () => {
      await request(app.getHttpServer())
        .get('/api/health/ready')
        .expect(200, { status: 'ok', database: 'up' });
    });
  });

  describe('unified error format', () => {
    it('unknown route → 404 in the API format', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/does-not-exist')
        .expect(404);
      expect(res.body).toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });
      expect(keysOf(res.body)).toEqual(['code', 'message', 'status']);
      expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('a domain error maps to its status, code and details', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/test/conflict')
        .expect(409);
      expect(res.body).toMatchObject({
        code: 'DUPLICATE_NUMBER',
        details: { number: '#228' },
      });
      await request(app.getHttpServer()).get('/api/test/not-found').expect(404);
      await request(app.getHttpServer()).get('/api/test/rule').expect(422);
    });

    it('an unexpected error returns 500 without leaking internals', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/test/explode')
        .expect(500);
      expect(res.body.code).toBe('INTERNAL_ERROR');
      expect(JSON.stringify(res.body)).not.toContain('secreto');
    });

    it('keeps a valid x-request-id and returns it', async () => {
      const id = '123e4567-e89b-12d3-a456-426614174000';
      const res = await request(app.getHttpServer())
        .get('/api/health')
        .set('x-request-id', id)
        .expect(200);
      expect(res.headers['x-request-id']).toBe(id);
    });
  });

  describe('zod validation', () => {
    it('accepts and transforms valid data', async () => {
      await request(app.getHttpServer())
        .post('/api/test/validate')
        .send({ number: '228', reason: 'error de digitación' })
        .expect(201, { number: 228, reason: 'error de digitación' });
    });

    it('rejects invalid data with 400 and one detail per field', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/test/validate')
        .send({ number: -1, reason: 'x' })
        .expect(400);
      expect(res.body).toMatchObject({ status: 400, code: 'VALIDATION' });
      expect(
        (res.body.details as { field: string }[])
          .map((d) => d.field)
          .sort((a, b) => a.localeCompare(b)),
      ).toEqual(['number', 'reason']);
    });
  });

  describe('test database', () => {
    it('cleanDatabase leaves the tables empty between tests', async () => {
      await prisma.user.create({
        data: {
          email: 'x@test.lab',
          name: 'X',
          role: 'ADMIN',
          passwordHash: randomBytes(16).toString('hex'),
        },
      });
      expect(await prisma.user.count()).toBe(1);
      await cleanDatabase(prisma);
      expect(await prisma.user.count()).toBe(0);
    });
  });
});
