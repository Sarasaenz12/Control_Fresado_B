-- CreateTable
CREATE TABLE "AreaChange" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "fromArea" "OrderArea" NOT NULL,
    "toArea" "OrderArea" NOT NULL,
    "changedById" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AreaChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AreaChange_orderId_idx" ON "AreaChange"("orderId");

-- AddForeignKey
ALTER TABLE "AreaChange" ADD CONSTRAINT "AreaChange_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AreaChange" ADD CONSTRAINT "AreaChange_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

