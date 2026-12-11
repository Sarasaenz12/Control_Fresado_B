-- CreateTable
CREATE TABLE "AuthorizationChange" (
    "id" TEXT NOT NULL,
    "procedureId" TEXT NOT NULL,
    "fromStatus" "Authorization" NOT NULL,
    "toStatus" "Authorization" NOT NULL,
    "changedById" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthorizationChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuthorizationChange_procedureId_idx" ON "AuthorizationChange"("procedureId");

-- AddForeignKey
ALTER TABLE "AuthorizationChange" ADD CONSTRAINT "AuthorizationChange_procedureId_fkey" FOREIGN KEY ("procedureId") REFERENCES "OrderProcedure"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthorizationChange" ADD CONSTRAINT "AuthorizationChange_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

