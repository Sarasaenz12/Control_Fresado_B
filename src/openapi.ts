import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function crearDocumentoOpenApi(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Vantia — API de control de fresado')
    .setDescription(
      'Órdenes, discos, inventario, verificación y producción de un laboratorio dental.',
    )
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, config);
}

/** Documentación interactiva en /api/docs (solo fuera de producción). */
export function montarDocumentacion(app: INestApplication) {
  SwaggerModule.setup('api/docs', app, crearDocumentoOpenApi(app), {
    jsonDocumentUrl: 'api/docs-json',
  });
}
