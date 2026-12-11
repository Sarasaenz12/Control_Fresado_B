-- CreateEnum
CREATE TYPE "ProductionState" AS ENUM ('RECEIVED', 'IN_PRODUCTION', 'READY', 'DELIVERED');

-- CreateTable
CREATE TABLE "ProcedureProduction" (
    "procedureId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "state" "ProductionState" NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT NOT NULL,

    CONSTRAINT "ProcedureProduction_pkey" PRIMARY KEY ("procedureId")
);

-- CreateIndex
CREATE INDEX "ProcedureProduction_orderId_idx" ON "ProcedureProduction"("orderId");

-- CreateIndex
CREATE INDEX "ProcedureProduction_state_idx" ON "ProcedureProduction"("state");

-- AddForeignKey
ALTER TABLE "ProcedureProduction" ADD CONSTRAINT "ProcedureProduction_procedureId_fkey" FOREIGN KEY ("procedureId") REFERENCES "OrderProcedure"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcedureProduction" ADD CONSTRAINT "ProcedureProduction_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcedureProduction" ADD CONSTRAINT "ProcedureProduction_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

