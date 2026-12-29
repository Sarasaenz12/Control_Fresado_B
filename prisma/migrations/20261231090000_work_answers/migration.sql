-- Lo que se pregunta de cada trabajo se guarda por separado para poder cambiarlo; el texto se arma al leer.
ALTER TABLE "OrderProcedure" ADD COLUMN "answers" JSONB;
-- Lo que estaba escrito no se pierde: queda como indicaciones.
UPDATE "OrderProcedure" SET "answers" = jsonb_build_object('notes', "details") WHERE "details" IS NOT NULL;
ALTER TABLE "OrderProcedure" DROP COLUMN "details";
