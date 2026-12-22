-- CreateEnum
CREATE TYPE "ProductCategory" AS ENUM ('CROWN', 'VENEER', 'INLAY', 'PROVISIONAL', 'SERVICE');

-- CreateEnum
CREATE TYPE "ProductAudience" AS ENUM ('DOCTOR', 'DENTAL_TECHNICIAN', 'PUBLIC');

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "category" "ProductCategory" NOT NULL,
    "material" TEXT,
    "photoKey" TEXT,
    "photoMimeType" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductVersion" (
    "productId" TEXT NOT NULL,
    "audience" "ProductAudience" NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "note" TEXT,
    "facts" TEXT[],
    "price" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ProductVersion_pkey" PRIMARY KEY ("productId","audience")
);

-- CreateIndex
CREATE UNIQUE INDEX "Product_photoKey_key" ON "Product"("photoKey");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVersion_audience_key_key" ON "ProductVersion"("audience", "key");

-- AddForeignKey
ALTER TABLE "ProductVersion" ADD CONSTRAINT "ProductVersion_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- La versión pública nunca lleva precio, y un precio siempre es mayor que cero.
ALTER TABLE "ProductVersion" ADD CONSTRAINT "ProductVersion_price_check"
  CHECK ("price" IS NULL OR ("price" > 0 AND "audience" <> 'PUBLIC'));
