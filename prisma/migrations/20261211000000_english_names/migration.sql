-- Nombres en inglés para el modelo de usuarios. Solo renombra: conserva los datos existentes.
ALTER TYPE "Rol" RENAME TO "Role";
ALTER TYPE "Role" RENAME VALUE 'TECNICO' TO 'TECHNICIAN';

ALTER TABLE "Usuario" RENAME TO "User";
ALTER TABLE "User" RENAME COLUMN "correo" TO "email";
ALTER TABLE "User" RENAME COLUMN "nombre" TO "name";
ALTER TABLE "User" RENAME COLUMN "rol" TO "role";
ALTER TABLE "User" RENAME COLUMN "activo" TO "active";
ALTER TABLE "User" RENAME COLUMN "creadoEn" TO "createdAt";
ALTER TABLE "User" RENAME COLUMN "actualizadoEn" TO "updatedAt";

ALTER TABLE "User" RENAME CONSTRAINT "Usuario_pkey" TO "User_pkey";
ALTER INDEX "Usuario_correo_key" RENAME TO "User_email_key";
