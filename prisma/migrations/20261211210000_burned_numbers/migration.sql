-- CreateTable
CREATE TABLE "BurnedNumber" (
    "id" TEXT NOT NULL,
    "series" "DiscSeries" NOT NULL,
    "sequence" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "discId" TEXT NOT NULL,
    "burnedById" TEXT NOT NULL,
    "burnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BurnedNumber_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BurnedNumber_discId_idx" ON "BurnedNumber"("discId");

-- CreateIndex
CREATE UNIQUE INDEX "BurnedNumber_series_sequence_key" ON "BurnedNumber"("series", "sequence");

-- AddForeignKey
ALTER TABLE "BurnedNumber" ADD CONSTRAINT "BurnedNumber_discId_fkey" FOREIGN KEY ("discId") REFERENCES "Disc"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BurnedNumber" ADD CONSTRAINT "BurnedNumber_burnedById_fkey" FOREIGN KEY ("burnedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

