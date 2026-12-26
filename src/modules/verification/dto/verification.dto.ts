import { z } from 'zod';
import { isValidDay } from '../../../common/time/day-range.js';

export const verifySchema = z.object({
  /** Id interno del disco (no su número). */
  discId: z.string().uuid(),
  /** Piezas fresadas válidas (la unidad es la pieza, no el diente). */
  pieces: z.number().int().min(1).max(999),
});
export type VerifyDto = z.infer<typeof verifySchema>;

/** Todos los discos con que se fresó un procedimiento, de una vez. */
export const millingSchema = z.object({
  entries: z.array(verifySchema).min(1).max(20),
  /** Día real de fresado; sin él, no se sabe. */
  milledOn: z.string().refine(isValidDay, 'Fecha inválida').nullish(),
  notes: z.string().max(500).optional(),
});
export type MillingDto = z.infer<typeof millingSchema>;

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

/** Un reproceso hecho con uno o varios discos. */
export const reprocessMillingSchema = reprocessSchema
  .omit({ discId: true, pieces: true })
  .extend({ entries: z.array(verifySchema).min(1).max(20) });
export type ReprocessMillingDto = z.infer<typeof reprocessMillingSchema>;

export const revertSchema = z.object({
  /** Obligatorio; el servicio lo limpia y valida (3 a 200 caracteres). */
  reason: z.string().max(1000),
});
export type RevertDto = z.infer<typeof revertSchema>;
