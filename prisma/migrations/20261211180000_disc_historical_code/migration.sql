-- AlterTable
ALTER TABLE "Disc" ADD COLUMN     "historicalCode" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Disc_historicalCode_key" ON "Disc"("historicalCode");
