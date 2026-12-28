-- CreateTable
CREATE TABLE "OrderRequest" (
    "orderId" TEXT NOT NULL,
    "observations" TEXT,
    "paymentMethod" "PaymentMethod",
    "patientName" TEXT,
    "patientIdentification" TEXT,
    "consentAt" TIMESTAMP(3),
    "consentById" TEXT,

    CONSTRAINT "OrderRequest_pkey" PRIMARY KEY ("orderId")
);

-- CreateTable
CREATE TABLE "OrderFile" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "fileKey" TEXT,
    "name" TEXT,
    "size" INTEGER,
    "url" TEXT,
    "uploadedById" TEXT,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "OrderFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderFile_fileKey_key" ON "OrderFile"("fileKey");

-- CreateIndex
CREATE UNIQUE INDEX "OrderFile_orderId_position_key" ON "OrderFile"("orderId", "position");

-- AddForeignKey
ALTER TABLE "OrderRequest" ADD CONSTRAINT "OrderRequest_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderRequest" ADD CONSTRAINT "OrderRequest_consentById_fkey" FOREIGN KEY ("consentById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderFile" ADD CONSTRAINT "OrderFile_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderFile" ADD CONSTRAINT "OrderFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

