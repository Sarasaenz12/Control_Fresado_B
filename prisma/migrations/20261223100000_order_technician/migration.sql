-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "technicianId" TEXT;

-- CreateIndex
CREATE INDEX "Order_technicianId_idx" ON "Order"("technicianId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Las órdenes que ya existen quedan con el técnico activo, si hay uno solo: así no desaparecen de su tablero.
UPDATE "Order" SET "technicianId" = (SELECT "id" FROM "User" WHERE "role" = 'TECHNICIAN' AND "active")
WHERE (SELECT count(*) FROM "User" WHERE "role" = 'TECHNICIAN' AND "active") = 1;
