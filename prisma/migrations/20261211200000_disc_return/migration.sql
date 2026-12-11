-- CreateEnum
CREATE TYPE "UseOutcome" AS ENUM ('EXHAUSTED', 'REUSABLE');

-- AlterTable
ALTER TABLE "DiscUse" ADD COLUMN     "outcome" "UseOutcome",
ADD COLUMN     "returnedById" TEXT,
ALTER COLUMN "endedAt" SET DATA TYPE DATE;

-- AddForeignKey
ALTER TABLE "DiscUse" ADD CONSTRAINT "DiscUse_returnedById_fkey" FOREIGN KEY ("returnedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

