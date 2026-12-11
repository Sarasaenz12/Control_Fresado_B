import { StandardSchemaValidationPipe } from '@nestjs/common';
import { InvalidData } from '../errors/domain-error.js';

/**
 * Validación global con esquemas zod (Standard Schema): `@Body({ schema })`, `@Param('id', { schema })`.
 * Los errores salen con el formato único de la API (400, código VALIDATION).
 */
export function createValidationPipe() {
  return new StandardSchemaValidationPipe({
    exceptionFactory: (issues) =>
      new InvalidData(
        issues.map((i) => ({
          field:
            (i.path ?? [])
              .map((p) => (typeof p === 'object' ? String(p.key) : String(p)))
              .join('.') || '(body)',
          message: i.message,
        })),
      ),
  });
}
