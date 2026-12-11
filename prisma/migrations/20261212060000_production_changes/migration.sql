-- CreateTable
CREATE TABLE "ProductionChange" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "procedureId" TEXT NOT NULL,
    "fromState" "ProductionState" NOT NULL,
    "toState" "ProductionState" NOT NULL,
    "reason" TEXT,
    "changedById" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductionChange_changedAt_idx" ON "ProductionChange"("changedAt");

-- CreateIndex
CREATE INDEX "ProductionChange_changedById_changedAt_idx" ON "ProductionChange"("changedById", "changedAt");

-- CreateIndex
CREATE INDEX "ProductionChange_orderId_idx" ON "ProductionChange"("orderId");

-- AddForeignKey
ALTER TABLE "ProductionChange" ADD CONSTRAINT "ProductionChange_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionChange" ADD CONSTRAINT "ProductionChange_procedureId_fkey" FOREIGN KEY ("procedureId") REFERENCES "OrderProcedure"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionChange" ADD CONSTRAINT "ProductionChange_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

