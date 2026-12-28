-- Pedidos que envía el cliente desde el catálogo.
ALTER TABLE "Order" ADD COLUMN "placedById" TEXT, ADD COLUMN "requestKey" TEXT;
CREATE UNIQUE INDEX "Order_requestKey_key" ON "Order"("requestKey");
ALTER TABLE "Order" ADD CONSTRAINT "Order_placedById_fkey" FOREIGN KEY ("placedById") REFERENCES "ClientAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Lo que el cliente respondió y no cabe en dientes ni color (sobre implante, indicaciones).
ALTER TABLE "OrderProcedure" ADD COLUMN "details" TEXT;
