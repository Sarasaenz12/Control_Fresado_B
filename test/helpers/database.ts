import type { PrismaService } from '../../src/prisma/prisma.service.js';

/**
 * Vacía todas las tablas de la base de pruebas (menos el control de migraciones).
 * Se niega a correr si la base no se llama «test»: así nunca borra datos de desarrollo ni de producción.
 */
export async function cleanDatabase(prisma: PrismaService) {
  const [{ current_database: name }] = await prisma.$queryRaw<
    { current_database: string }[]
  >`SELECT current_database()`;
  if (!/test/i.test(name)) {
    throw new Error(
      `cleanDatabase se niega a correr en la base «${name}»: el nombre debe contener «test».`,
    );
  }
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`,
  );
}
