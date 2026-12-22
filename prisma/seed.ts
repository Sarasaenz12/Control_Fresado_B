// Datos ficticios para desarrollo. NUNCA datos reales de pacientes, clínicas ni de los archivos de Camila.
// Uso: npm run prisma:seed
// Contraseña de los usuarios de demo: variable SEED_PASSWORD; si no existe se genera una al azar y se imprime una sola vez.
import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const demoUsers = [
  {
    email: 'camila@vantia.lab',
    name: 'Camila (demo)',
    role: 'ADMIN' as const,
  },
  {
    email: 'leidy@vantia.lab',
    name: 'Leidy (demo)',
    role: 'RECEPTION' as const,
  },
  {
    email: 'edgar@vantia.lab',
    name: 'Edgar (demo)',
    role: 'TECHNICIAN' as const,
  },
];

async function main() {
  const generated = process.env.SEED_PASSWORD
    ? null
    : randomBytes(9).toString('base64url');
  const passwordHash = await bcrypt.hash(
    process.env.SEED_PASSWORD ?? generated!,
    12,
  );

  let created = 0;
  for (const u of demoUsers) {
    const exists = await prisma.user.findUnique({
      where: { email: u.email },
    });
    if (exists) continue; // idempotente: no pisa usuarios ni contraseñas existentes
    await prisma.user.create({ data: { ...u, passwordHash } });
    created++;
  }

  console.log(
    `Seed listo: ${created} usuario(s) de demo creado(s), ${demoUsers.length - created} ya existían.`,
  );
  if (created > 0 && generated)
    console.log(
      `Contraseña generada para los usuarios de demo (no se vuelve a mostrar): ${generated}`,
    );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
