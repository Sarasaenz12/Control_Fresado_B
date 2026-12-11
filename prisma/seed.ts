// Datos ficticios para desarrollo. NUNCA datos reales de pacientes, clínicas ni de los archivos de Camila.
// Uso: npm run prisma:seed
// Contraseña de los usuarios de demo: variable SEED_PASSWORD; si no existe se genera una al azar y se imprime una sola vez.
import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const usuariosDemo = [
  {
    correo: 'camila@vantia.lab',
    nombre: 'Camila (demo)',
    rol: 'ADMIN' as const,
  },
  {
    correo: 'edgar@vantia.lab',
    nombre: 'Edgar (demo)',
    rol: 'TECNICO' as const,
  },
];

async function main() {
  const generada = process.env.SEED_PASSWORD
    ? null
    : randomBytes(9).toString('base64url');
  const hash = await bcrypt.hash(process.env.SEED_PASSWORD ?? generada!, 12);

  let creados = 0;
  for (const u of usuariosDemo) {
    const existe = await prisma.usuario.findUnique({
      where: { correo: u.correo },
    });
    if (existe) continue; // idempotente: no pisa usuarios ni contraseñas existentes
    await prisma.usuario.create({ data: { ...u, passwordHash: hash } });
    creados++;
  }

  console.log(
    `Seed listo: ${creados} usuario(s) de demo creado(s), ${usuariosDemo.length - creados} ya existían.`,
  );
  if (creados > 0 && generada)
    console.log(
      `Contraseña generada para los usuarios de demo (no se vuelve a mostrar): ${generada}`,
    );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
