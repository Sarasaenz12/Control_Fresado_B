-- Código fijo de cada cliente. Los que ya existen lo reciben por orden de creación, cada tipo con su cuenta.
ALTER TABLE "Client" ADD COLUMN "code" TEXT;

UPDATE "Client" c
SET "code" = n.prefix || lpad(n.position::text, greatest(3, length(n.position::text)), '0')
FROM (
  SELECT "id",
         CASE "type" WHEN 'DOCTOR' THEN 'CD' ELSE 'CT' END AS prefix,
         row_number() OVER (PARTITION BY "type" ORDER BY "createdAt", "id") AS position
  FROM "Client"
) n
WHERE n."id" = c."id";

ALTER TABLE "Client" ALTER COLUMN "code" SET NOT NULL;

CREATE UNIQUE INDEX "Client_code_key" ON "Client"("code");
