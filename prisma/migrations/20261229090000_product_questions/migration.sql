-- Qué se le pregunta al cliente al pedir cada producto en el catálogo (lo mismo que pregunta el formulario).
CREATE TYPE "ProductQuestions" AS ENUM ('CROWN', 'TOOTH', 'PER_TOOTH', 'SUPPORT', 'COLOR_SERVICE', 'ANODIZING', 'ABUTMENT', 'MODEL_SCAN', 'PATIENT_SCAN', 'QUANTITY');

ALTER TABLE "Product" ADD COLUMN "questions" "ProductQuestions" NOT NULL DEFAULT 'QUANTITY';

UPDATE "Product" SET "questions" = 'CROWN' WHERE "category" = 'CROWN';
UPDATE "Product" SET "questions" = 'TOOTH' WHERE "category" IN ('VENEER', 'INLAY', 'PROVISIONAL');

-- Los que no se deducen de la categoría: una sola vez, por el nombre que tienen hoy. Desde aquí los elige Camila.
UPDATE "Product" p SET "questions" = q."questions"::"ProductQuestions"
FROM (VALUES
  ('cofia%', 'TOOTH'),
  ('integracion gingival%', 'PER_TOOTH'),
  ('apoyos adicionales%', 'SUPPORT'),
  ('toma de color%', 'COLOR_SERVICE'),
  ('abutment chroma%', 'ANODIZING'),
  ('barra de titanio chroma%', 'ANODIZING'),
  ('creacion de abutments%', 'ABUTMENT'),
  ('escaner de modelo%', 'MODEL_SCAN'),
  ('escaner de paciente%', 'PATIENT_SCAN')
) AS q("name", "questions")
WHERE EXISTS (SELECT 1 FROM "ProductVersion" v WHERE v."productId" = p."id" AND v."key" LIKE q."name");

ALTER TABLE "Product" ALTER COLUMN "questions" DROP DEFAULT;
