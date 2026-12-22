-- Estrellas del catálogo (nivel estético), de 1 a 5. Nulo = no aplica.
ALTER TABLE "Product" ADD COLUMN "aestheticLevel" INTEGER;

ALTER TABLE "Product" ADD CONSTRAINT "Product_aestheticLevel_check"
  CHECK ("aestheticLevel" BETWEEN 1 AND 5);
