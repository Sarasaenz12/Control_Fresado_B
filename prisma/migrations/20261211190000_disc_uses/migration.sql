-- CreateTable
CREATE TABLE "DiscUse" (
    "id" TEXT NOT NULL,
    "discId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "deliveredById" TEXT NOT NULL,
    "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "DiscUse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DiscUse_discId_idx" ON "DiscUse"("discId");

-- CreateIndex
CREATE INDEX "DiscUse_recipientId_endedAt_idx" ON "DiscUse"("recipientId", "endedAt");

-- AddForeignKey
ALTER TABLE "DiscUse" ADD CONSTRAINT "DiscUse_discId_fkey" FOREIGN KEY ("discId") REFERENCES "Disc"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscUse" ADD CONSTRAINT "DiscUse_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscUse" ADD CONSTRAINT "DiscUse_deliveredById_fkey" FOREIGN KEY ("deliveredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

