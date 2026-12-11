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
import { configurarApp } from '../src/app.setup.js';
import {
  Conflicto,
  NoEncontrado,
  ReglaDeNegocio,
} from '../src/common/errors/error-de-dominio.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { limpiarBase } from './helpers/base-de-datos.js';

const esquemaEntrada = z.object({
  numero: z.coerce.number().int().positive(),
  motivo: z.string().min(3),
});

/** Controlador solo de pruebas: ejercita el filtro de errores y la validación sin depender de módulos de negocio. */
@Controller('prueba')
class ControladorPrueba {
  @Get('conflicto')
  conflicto() {
    throw new Conflicto('Número repetido', 'NUMERO_DUPLICADO', {
      numero: '#228',
    });
  }
  @Get('no-encontrado')
  noEncontrado() {
    throw new NoEncontrado('No existe');
  }
  @Get('regla')
  regla() {
    throw new ReglaDeNegocio('No permitido');
  }
  @Get('explota')
  explota() {
    throw new Error('detalle interno secreto');
  }
  @Post('validar')
  validar(
    @Body({ schema: esquemaEntrada }) cuerpo: z.infer<typeof esquemaEntrada>,
  ) {
    return cuerpo;
  }
}

describe('API (e2e, con base de datos de pruebas)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    Logger.overrideLogger(false);
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ControladorPrueba],
    }).compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await limpiarBase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('salud', () => {
    it('GET /api/health responde ok', async () => {
      await request(app.getHttpServer())
        .get('/api/health')
        .expect(200, { status: 'ok' });
    });

    it('GET /api/health/ready confirma la base de datos', async () => {
      await request(app.getHttpServer())
        .get('/api/health/ready')
        .expect(200, { status: 'ok', database: 'up' });
    });
  });

  describe('formato único de error', () => {
    it('ruta inexistente → 404 con el formato de la API', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/no-existe')
        .expect(404);
      expect(res.body).toMatchObject({
        estado: 404,
        codigo: 'NO_ENCONTRADO',
        ruta: '/api/no-existe',
      });
      expect(res.body.idPeticion).toBe(res.headers['x-request-id']);
    });

    it('un error de dominio se traduce a su estado, código y detalle', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/prueba/conflicto')
        .expect(409);
      expect(res.body).toMatchObject({
        codigo: 'NUMERO_DUPLICADO',
        detalle: { numero: '#228' },
      });
      await request(app.getHttpServer())
        .get('/api/prueba/no-encontrado')
        .expect(404);
      await request(app.getHttpServer()).get('/api/prueba/regla').expect(422);
    });

    it('un error inesperado devuelve 500 sin filtrar detalles internos', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/prueba/explota')
        .expect(500);
      expect(res.body.codigo).toBe('ERROR_INTERNO');
      expect(JSON.stringify(res.body)).not.toContain('secreto');
    });

    it('respeta un x-request-id válido y lo devuelve', async () => {
      const id = '123e4567-e89b-12d3-a456-426614174000';
      const res = await request(app.getHttpServer())
        .get('/api/health')
        .set('x-request-id', id)
        .expect(200);
      expect(res.headers['x-request-id']).toBe(id);
    });
  });

  describe('validación con zod', () => {
    it('acepta y transforma datos válidos', async () => {
      await request(app.getHttpServer())
        .post('/api/prueba/validar')
        .send({ numero: '228', motivo: 'error de digitación' })
        .expect(201, { numero: 228, motivo: 'error de digitación' });
    });

    it('rechaza datos inválidos con 400 y detalle por campo', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/prueba/validar')
        .send({ numero: -1, motivo: 'x' })
        .expect(400);
      expect(res.body).toMatchObject({ estado: 400, codigo: 'VALIDACION' });
      expect(
        (res.body.detalle as { campo: string }[])
          .map((d) => d.campo)
          .sort((a, b) => a.localeCompare(b)),
      ).toEqual(['motivo', 'numero']);
    });
  });

  describe('base de datos de pruebas', () => {
    it('limpiarBase deja las tablas vacías entre pruebas', async () => {
      await prisma.usuario.create({
        data: {
          correo: 'x@test.lab',
          nombre: 'X',
          rol: 'ADMIN',
          passwordHash: randomBytes(16).toString('hex'),
        },
      });
      expect(await prisma.usuario.count()).toBe(1);
      await limpiarBase(prisma);
      expect(await prisma.usuario.count()).toBe(0);
    });
  });
});
