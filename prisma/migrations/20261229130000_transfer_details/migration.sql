-- A dónde transfiere el cliente: la llave y su código QR.
ALTER TABLE "LabProfile" ADD COLUMN "transferKey" TEXT, ADD COLUMN "transferQrKey" TEXT;
