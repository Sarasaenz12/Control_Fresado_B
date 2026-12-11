-- CreateEnum
CREATE TYPE "CatalogKind" AS ENUM ('MATERIAL', 'BRAND', 'DISC_TYPE', 'COLOR');

-- CreateTable
CREATE TABLE "CatalogItem" (
    "id" TEXT NOT NULL,
    "kind" "CatalogKind" NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "CatalogItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CatalogItem_kind_key_key" ON "CatalogItem"("kind", "key");

