import { INestApplication, Logger, type Type } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { cleanDatabase } from './database.js';

export const PASSWORD = 'e2e-Password-1';

/** Claves de un objeto en orden alfabético (para comprobar que una respuesta trae solo lo necesario). */
export const keysOf = (value: object) =>
  Object.keys(value).sort((a, b) => a.localeCompare(b));

/**
 * Arranca la app real contra la base de pruebas, la deja vacía y crea una ADMIN y un TECHNICIAN con sesión iniciada.
 * Así cada e2e solo escribe lo que prueba.
 */
export async function startE2eApp(
  extraControllers: Type[] = [],
  /** Cambia piezas de la app (p. ej. un lector de Sheets falso) antes de compilarla. */
  customize: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
) {
  Logger.overrideLogger(false);
  const moduleRef = await customize(
    Test.createTestingModule({
      imports: [AppModule],
      controllers: extraControllers,
    }),
  ).compile();
  const app: INestApplication = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  const prisma = app.get(PrismaService);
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

  const api = () => request(app.getHttpServer());
  const login = (email: string, password = PASSWORD) =>
    api().post('/api/auth/login').send({ email, password });
  const tokenOf = async (email: string) =>
    (await login(email)).body.accessToken as string;
  const adminToken = await tokenOf('admin@test.lab');
  const techToken = await tokenOf('tech@test.lab');

  return {
    app,
    prisma,
    api,
    login,
    adminToken,
    techToken,
    asAdmin: (req: request.Test) =>
      req.set('Authorization', `Bearer ${adminToken}`),
    asTech: (req: request.Test) =>
      req.set('Authorization', `Bearer ${techToken}`),
    async close() {
      await cleanDatabase(prisma);
      await app.close();
    },
  };
}
