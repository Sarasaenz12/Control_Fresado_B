import { StandardSchemaValidationPipe } from '@nestjs/common';
import { DatosInvalidos } from '../errors/error-de-dominio.js';

/**
 * Validación global con esquemas zod (Standard Schema): `@Body({ schema })`, `@Param('id', { schema })`.
 * Los errores salen con el formato único de la API (400, código VALIDACION).
 */
export function crearPipeDeValidacion() {
  return new StandardSchemaValidationPipe({
    exceptionFactory: (issues) =>
      new DatosInvalidos(
        issues.map((i) => ({
          campo:
            (i.path ?? [])
              .map((p) => (typeof p === 'object' ? String(p.key) : String(p)))
              .join('.') || '(cuerpo)',
          mensaje: i.message,
        })),
      ),
  });
}
