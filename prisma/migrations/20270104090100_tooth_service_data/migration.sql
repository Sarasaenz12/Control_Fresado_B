-- Una sola vez, según el formulario de técnicos; desde aquí las elige Camila. Lo que ella ya cambió no se toca.
UPDATE "Product" p SET "questions" = 'TOOTH_SERVICE'
WHERE p."questions" = 'QUANTITY' AND EXISTS (
  SELECT 1 FROM "ProductVersion" v WHERE v."productId" = p."id" AND v."key" LIKE 'caracterizacion%'
);
