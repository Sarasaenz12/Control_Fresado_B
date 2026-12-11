-- CreateTable
CREATE TABLE "Verification" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "procedureId" TEXT NOT NULL,
    "discId" TEXT NOT NULL,
    "pieces" INTEGER NOT NULL,
    "discArea" "OrderArea",
    "orderArea" "OrderArea" NOT NULL,
    "areaWarning" BOOLEAN NOT NULL,
    "verifiedById" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Verification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Verification_orderId_idx" ON "Verification"("orderId");

-- CreateIndex
CREATE INDEX "Verification_discId_idx" ON "Verification"("discId");

-- CreateIndex
CREATE UNIQUE INDEX "Verification_procedureId_discId_key" ON "Verification"("procedureId", "discId");

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_procedureId_fkey" FOREIGN KEY ("procedureId") REFERENCES "OrderProcedure"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_discId_fkey" FOREIGN KEY ("discId") REFERENCES "Disc"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

