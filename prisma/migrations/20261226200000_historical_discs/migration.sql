-- AlterTable
ALTER TABLE "Disc" ALTER COLUMN "intakeId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "HistoricalDisc" (
    "discId" TEXT NOT NULL,
    "area" "OrderArea" NOT NULL,
    "deliveredOn" DATE,
    "endedOn" DATE,
    "notes" TEXT,

    CONSTRAINT "HistoricalDisc_pkey" PRIMARY KEY ("discId")
);

-- AddForeignKey
ALTER TABLE "HistoricalDisc" ADD CONSTRAINT "HistoricalDisc_discId_fkey" FOREIGN KEY ("discId") REFERENCES "Disc"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

