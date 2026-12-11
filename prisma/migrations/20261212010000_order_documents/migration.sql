-- CreateEnum
CREATE TYPE "DocumentKind" AS ENUM ('WORK_ORDER', 'PRICE_TICKET');

-- CreateEnum
CREATE TYPE "ReviewReason" AS ENUM ('NUMBER_NOT_FOUND', 'NUMBER_AMBIGUOUS', 'ORDER_NOT_FOUND', 'ALREADY_LINKED', 'PDF_INCOMPLETE');

-- CreateTable
CREATE TABLE "OrderDocument" (
    "id" TEXT NOT NULL,
    "kind" "DocumentKind" NOT NULL,
    "orderId" TEXT,
    "fileKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "detectedNumber" TEXT,
    "reviewReason" "ReviewReason",
    "uploadedById" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderDocument_fileKey_key" ON "OrderDocument"("fileKey");

-- CreateIndex
CREATE INDEX "OrderDocument_reviewReason_idx" ON "OrderDocument"("reviewReason");

-- CreateIndex
CREATE UNIQUE INDEX "OrderDocument_orderId_kind_key" ON "OrderDocument"("orderId", "kind");

-- AddForeignKey
ALTER TABLE "OrderDocument" ADD CONSTRAINT "OrderDocument_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderDocument" ADD CONSTRAINT "OrderDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

