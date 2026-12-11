import type { PrismaService } from '../../src/prisma/prisma.service.js';

/**
 * Vacía todas las tablas de la base de pruebas (menos el control de migraciones).
 * Se niega a correr si la base no se llama «test»: así nunca borra datos de desarrollo ni de producción.
 */
export async function limpiarBase(prisma: PrismaService) {
  const [{ current_database: nombre }] = await prisma.$queryRaw<
    { current_database: string }[]
  >`SELECT current_database()`;
  if (!/test/i.test(nombre)) {
    throw new Error(
      `limpiarBase se niega a correr en la base «${nombre}»: el nombre debe contener «test».`,
    );
  }
  const tablas = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tablas.length === 0) return;
  const lista = tablas.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${lista} RESTART IDENTITY CASCADE`,
  );
}
