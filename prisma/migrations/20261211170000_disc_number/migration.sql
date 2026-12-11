-- CreateEnum
CREATE TYPE "DiscSeries" AS ENUM ('NUMERIC', 'PM', 'J');

-- AlterTable
ALTER TABLE "Disc" ADD COLUMN     "sequence" INTEGER,
ADD COLUMN     "series" "DiscSeries";

-- CreateIndex
CREATE UNIQUE INDEX "Disc_series_sequence_key" ON "Disc"("series", "sequence");
