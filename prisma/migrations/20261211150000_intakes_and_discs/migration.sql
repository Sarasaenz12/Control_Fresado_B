-- CreateEnum
CREATE TYPE "DiscStatus" AS ENUM ('AVAILABLE', 'IN_USE', 'RETIRED', 'DELETED');

-- CreateTable
CREATE TABLE "Intake" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Intake_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntakeLine" (
    "id" TEXT NOT NULL,
    "intakeId" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "IntakeLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Disc" (
    "id" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "intakeId" TEXT NOT NULL,
    "status" "DiscStatus" NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Disc_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Intake_supplierId_invoiceNumber_key" ON "Intake"("supplierId", "invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "IntakeLine_intakeId_referenceId_key" ON "IntakeLine"("intakeId", "referenceId");

-- CreateIndex
CREATE INDEX "Disc_referenceId_status_idx" ON "Disc"("referenceId", "status");

-- AddForeignKey
ALTER TABLE "Intake" ADD CONSTRAINT "Intake_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "CatalogItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntakeLine" ADD CONSTRAINT "IntakeLine_intakeId_fkey" FOREIGN KEY ("intakeId") REFERENCES "Intake"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntakeLine" ADD CONSTRAINT "IntakeLine_referenceId_fkey" FOREIGN KEY ("referenceId") REFERENCES "DiscReference"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Disc" ADD CONSTRAINT "Disc_referenceId_fkey" FOREIGN KEY ("referenceId") REFERENCES "DiscReference"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Disc" ADD CONSTRAINT "Disc_intakeId_fkey" FOREIGN KEY ("intakeId") REFERENCES "Intake"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

