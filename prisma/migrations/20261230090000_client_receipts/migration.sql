-- Comprobantes que sube el cliente: esperan a que recepción anote el abono o diga por qué no sirven.
CREATE TABLE "ClientReceipt" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "fileKey" TEXT,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paymentId" TEXT,
    "rejectReason" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    CONSTRAINT "ClientReceipt_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClientReceipt_fileKey_key" ON "ClientReceipt"("fileKey");
CREATE UNIQUE INDEX "ClientReceipt_paymentId_key" ON "ClientReceipt"("paymentId");
CREATE INDEX "ClientReceipt_orderId_idx" ON "ClientReceipt"("orderId");
CREATE INDEX "ClientReceipt_reviewedAt_idx" ON "ClientReceipt"("reviewedAt");
ALTER TABLE "ClientReceipt" ADD CONSTRAINT "ClientReceipt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClientReceipt" ADD CONSTRAINT "ClientReceipt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ClientReceipt" ADD CONSTRAINT "ClientReceipt_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Una cotización también la responde el cliente desde el catálogo: en ese caso no hay trabajador.
ALTER TABLE "AuthorizationChange" ALTER COLUMN "changedById" DROP NOT NULL;
