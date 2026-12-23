-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "discount" INTEGER,
ADD COLUMN     "discountReason" TEXT;

-- AlterTable
ALTER TABLE "OrderProcedure" ADD COLUMN     "toQuote" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "unitPrice" INTEGER,
ADD COLUMN     "units" INTEGER;

