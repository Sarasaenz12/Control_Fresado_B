-- CreateEnum
CREATE TYPE "OrderArea" AS ENUM ('LAB', 'CLINIC');

-- CreateEnum
CREATE TYPE "OrderPriority" AS ENUM ('NORMAL', 'PRIME');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PARTIAL', 'PAID');

-- CreateEnum
CREATE TYPE "Authorization" AS ENUM ('AUTHORIZED', 'PENDING_QUOTE', 'REJECTED');

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "client" TEXT NOT NULL,
    "area" "OrderArea" NOT NULL,
    "priority" "OrderPriority" NOT NULL DEFAULT 'NORMAL',
    "paymentStatus" "PaymentStatus",
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderProcedure" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "workType" TEXT NOT NULL,
    "pieces" INTEGER NOT NULL,
    "authorization" "Authorization" NOT NULL DEFAULT 'AUTHORIZED',

    CONSTRAINT "OrderProcedure_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Order_number_key" ON "Order"("number");

-- CreateIndex
CREATE INDEX "Order_area_idx" ON "Order"("area");

-- CreateIndex
CREATE INDEX "Order_receivedAt_idx" ON "Order"("receivedAt");

-- CreateIndex
CREATE INDEX "OrderProcedure_orderId_idx" ON "OrderProcedure"("orderId");

-- CreateIndex
CREATE INDEX "OrderProcedure_authorization_idx" ON "OrderProcedure"("authorization");

-- AddForeignKey
ALTER TABLE "OrderProcedure" ADD CONSTRAINT "OrderProcedure_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

