-- DropIndex
DROP INDEX "Verification_procedureId_discId_key";

-- AlterTable
ALTER TABLE "Verification" ADD COLUMN     "revertReason" TEXT,
ADD COLUMN     "revertedAt" TIMESTAMP(3),
ADD COLUMN     "revertedById" TEXT;

-- AlterTable
ALTER TABLE "Reprocess" ADD COLUMN     "revertReason" TEXT,
ADD COLUMN     "revertedAt" TIMESTAMP(3),
ADD COLUMN     "revertedById" TEXT;

-- CreateIndex
CREATE INDEX "Verification_procedureId_discId_idx" ON "Verification"("procedureId", "discId");

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_revertedById_fkey" FOREIGN KEY ("revertedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reprocess" ADD CONSTRAINT "Reprocess_revertedById_fkey" FOREIGN KEY ("revertedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Un procedimiento se confirma una sola vez por disco VIGENTE: una verificación revertida libera el par para corregirla.
CREATE UNIQUE INDEX "Verification_procedureId_discId_active_key"
  ON "Verification"("procedureId", "discId") WHERE "revertedAt" IS NULL;

-- Una reversión siempre dice cuándo, quién y por qué (las tres cosas o ninguna).
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_revert_complete"
  CHECK (("revertedAt" IS NULL AND "revertedById" IS NULL AND "revertReason" IS NULL)
      OR ("revertedAt" IS NOT NULL AND "revertedById" IS NOT NULL AND "revertReason" IS NOT NULL));
ALTER TABLE "Reprocess" ADD CONSTRAINT "Reprocess_revert_complete"
  CHECK (("revertedAt" IS NULL AND "revertedById" IS NULL AND "revertReason" IS NULL)
      OR ("revertedAt" IS NOT NULL AND "revertedById" IS NOT NULL AND "revertReason" IS NOT NULL));
