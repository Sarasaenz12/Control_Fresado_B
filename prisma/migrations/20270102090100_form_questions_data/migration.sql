-- Aparte de la anterior: un valor nuevo del tipo no se puede usar en la misma transacción que lo crea.
-- Una sola vez, según el formulario de hoy; desde aquí las elige Camila.
-- Carillas e incrustaciones ya no preguntan apoyos.
UPDATE "Product" SET "questions" = 'PER_TOOTH' WHERE "category" IN ('VENEER', 'INLAY') AND "questions" = 'TOOTH';
UPDATE "Product" SET "questions" = 'PROVISIONAL' WHERE "category" = 'PROVISIONAL' AND "questions" = 'TOOTH';
-- La encía adicional de una corona se cobra con la CAD/CAM por diente.
UPDATE "Product" p SET "questions" = 'GINGIVA'
WHERE p."questions" = 'PER_TOOTH' AND EXISTS (
  SELECT 1 FROM "ProductVersion" v
  WHERE v."productId" = p."id" AND v."key" LIKE 'integracion gingival cad_cam (por diente)%'
);
