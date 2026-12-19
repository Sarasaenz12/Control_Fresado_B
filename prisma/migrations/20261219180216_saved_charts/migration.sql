-- CreateEnum
CREATE TYPE "ChartMetric" AS ENUM ('VALID_PIECES', 'AVAILABLE_DISCS');

-- CreateEnum
CREATE TYPE "ChartDimension" AS ENUM ('DAY', 'WEEK', 'MONTH', 'AREA', 'MATERIAL', 'PROCEDURE', 'REFERENCE');

-- CreateEnum
CREATE TYPE "ChartType" AS ENUM ('BAR', 'HBAR', 'LINE', 'AREA', 'PIE', 'DONUT', 'TABLE');

-- CreateTable
CREATE TABLE "SavedChart" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "metric" "ChartMetric" NOT NULL,
    "dimension" "ChartDimension" NOT NULL,
    "chartType" "ChartType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedChart_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SavedChart_ownerId_updatedAt_idx" ON "SavedChart"("ownerId", "updatedAt");

-- AddForeignKey
ALTER TABLE "SavedChart" ADD CONSTRAINT "SavedChart_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
