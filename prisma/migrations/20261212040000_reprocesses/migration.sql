-- CreateTable
CREATE TABLE "Reprocess" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "procedureId" TEXT NOT NULL,
    "originalVerificationId" TEXT NOT NULL,
    "discId" TEXT NOT NULL,
    "pieces" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reprocess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Reprocess_orderId_idx" ON "Reprocess"("orderId");

-- CreateIndex
CREATE INDEX "Reprocess_originalVerificationId_idx" ON "Reprocess"("originalVerificationId");

-- CreateIndex
CREATE INDEX "Reprocess_discId_idx" ON "Reprocess"("discId");

-- AddForeignKey
ALTER TABLE "Reprocess" ADD CONSTRAINT "Reprocess_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reprocess" ADD CONSTRAINT "Reprocess_procedureId_fkey" FOREIGN KEY ("procedureId") REFERENCES "OrderProcedure"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reprocess" ADD CONSTRAINT "Reprocess_originalVerificationId_fkey" FOREIGN KEY ("originalVerificationId") REFERENCES "Verification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reprocess" ADD CONSTRAINT "Reprocess_discId_fkey" FOREIGN KEY ("discId") REFERENCES "Disc"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reprocess" ADD CONSTRAINT "Reprocess_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

