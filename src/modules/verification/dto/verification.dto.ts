import { z } from 'zod';

export const verifySchema = z.object({
  /** Id interno del disco (no su número). */
  discId: z.string().uuid(),
  /** Piezas fresadas válidas (la unidad es la pieza, no el diente). */
  pieces: z.number().int().min(1).max(999),
});
export type VerifyDto = z.infer<typeof verifySchema>;

export const reprocessSchema = z.object({
  /** Fresado original (verificación) que se rehízo; debe ser del mismo procedimiento. */
  originalVerificationId: z.string().uuid(),
  /** Disco con el que se rehízo (puede ser otro). */
  discId: z.string().uuid(),
  pieces: z.number().int().min(1).max(999),
  /** Obligatorio; el servicio lo limpia y valida (3 a 200 caracteres). */
  reason: z.string().max(1000),
});
export type ReprocessDto = z.infer<typeof reprocessSchema>;

export const revertSchema = z.object({
  /** Obligatorio; el servicio lo limpia y valida (3 a 200 caracteres). */
  reason: z.string().max(1000),
});
export type RevertDto = z.infer<typeof revertSchema>;
