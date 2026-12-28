-- CreateEnum
CREATE TYPE "EmailLinkPurpose" AS ENUM ('CONFIRM_EMAIL', 'RESET_PASSWORD');

-- CreateTable
CREATE TABLE "ClientEmailLink" (
    "accountId" TEXT NOT NULL,
    "purpose" "EmailLinkPurpose" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientEmailLink_pkey" PRIMARY KEY ("accountId","purpose")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientEmailLink_tokenHash_key" ON "ClientEmailLink"("tokenHash");

-- AddForeignKey
ALTER TABLE "ClientEmailLink" ADD CONSTRAINT "ClientEmailLink_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ClientAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

