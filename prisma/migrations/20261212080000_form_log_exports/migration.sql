-- CreateEnum
CREATE TYPE "ExportKind" AS ENUM ('VERIFICATION', 'REPROCESS');

-- CreateTable
CREATE TABLE "FormLogExport" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" "ExportKind" NOT NULL,
    "cells" JSONB NOT NULL,
    "sourceAt" TIMESTAMP(3) NOT NULL,
    "enqueuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "FormLogExport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FormLogExport_key_key" ON "FormLogExport"("key");

-- CreateIndex
CREATE INDEX "FormLogExport_sentAt_nextAttemptAt_idx" ON "FormLogExport"("sentAt", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "FormLogExport_sourceAt_idx" ON "FormLogExport"("sourceAt");

