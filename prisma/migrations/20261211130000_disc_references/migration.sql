-- CreateTable
CREATE TABLE "DiscReference" (
    "id" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "discTypeId" TEXT NOT NULL,
    "colorId" TEXT NOT NULL,
    "diameter" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "minStock" INTEGER,
    "code" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "DiscReference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DiscReference_materialId_brandId_discTypeId_colorId_diamete_key" ON "DiscReference"("materialId", "brandId", "discTypeId", "colorId", "diameter", "height");

-- AddForeignKey
ALTER TABLE "DiscReference" ADD CONSTRAINT "DiscReference_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "CatalogItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscReference" ADD CONSTRAINT "DiscReference_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "CatalogItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscReference" ADD CONSTRAINT "DiscReference_discTypeId_fkey" FOREIGN KEY ("discTypeId") REFERENCES "CatalogItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscReference" ADD CONSTRAINT "DiscReference_colorId_fkey" FOREIGN KEY ("colorId") REFERENCES "CatalogItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

