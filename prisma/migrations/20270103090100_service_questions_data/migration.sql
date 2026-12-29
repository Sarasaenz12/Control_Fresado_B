-- Una sola vez, según el formulario de hoy; desde aquí las elige Camila. Lo que ella ya cambió no se toca.
UPDATE "Product" p SET "questions" = m."questions"::"ProductQuestions"
FROM (VALUES
  ('ANODIZING', 'abutment chroma%', 'ABUTMENT_COLOR'),
  ('QUANTITY', 'definicion de aditamentos para implantes desconocidos%', 'IMPLANT_PARTS'),
  ('QUANTITY', 'impresion de modelo', 'MODEL_PRINT'),
  ('QUANTITY', 'impresion de modelo 3d', 'MODEL_PRINT'),
  ('QUANTITY', 'impresion de modelos articulados%', 'ARTICULATED_MODELS'),
  ('QUANTITY', 'modelos a partir de impresion%', 'IMPRESSION_MODELS'),
  ('QUANTITY', 'solicitar asistencia%', 'ASSISTANCE')
) AS m("before", "key", "questions")
WHERE p."questions" = m."before"::"ProductQuestions" AND EXISTS (
  SELECT 1 FROM "ProductVersion" v WHERE v."productId" = p."id" AND v."key" LIKE m."key"
);
