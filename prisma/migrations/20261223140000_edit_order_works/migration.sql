-- AlterTable
ALTER TABLE "OrderProcedure" ADD COLUMN     "editSummary" TEXT,
ADD COLUMN     "editedAt" TIMESTAMP(3),
ADD COLUMN     "removedAt" TIMESTAMP(3);

