import { z } from 'zod';
import { DISC_STATUSES } from '../domain/disc.js';
import { DISC_SERIES } from '../domain/disc-number.js';
import { DISC_AREAS, HISTORICAL_STATUSES } from '../domain/historical-disc.js';
import { RETURN_OUTCOMES } from '../domain/disc-return.js';

const series = z.enum(DISC_SERIES);

export const listDiscsQuerySchema = z.object({
  status: z.enum(DISC_STATUSES).optional(),
  referenceId: z.string().uuid().optional(),
  /** `true` = solo los discos sin número. */
  unnumbered: z.enum(['true', 'false']).optional(),
});
export type ListDiscsQueryDto = z.infer<typeof listDiscsQuerySchema>;

export const nextNumberQuerySchema = z.object({ series });
export type NextNumberQueryDto = z.infer<typeof nextNumberQuerySchema>;

/** Serie y secuencia a consultar (la query llega como texto: se convierte a entero). */
export const numberAvailabilityQuerySchema = z.object({
  series,
  sequence: z.coerce.number().int().min(1).max(999_999),
});
export type NumberAvailabilityQueryDto = z.infer<
  typeof numberAvailabilityQuerySchema
>;

export const assignNumberSchema = z.object({
  series,
  sequence: z.number().int().min(1).max(999_999),
});
export type AssignNumberDto = z.infer<typeof assignNumberSchema>;

/** `null` o texto vacío quita el código. */
export const historicalCodeSchema = z.object({
  code: z.string().trim().max(40).nullable(),
});
export type HistoricalCodeDto = z.infer<typeof historicalCodeSchema>;

/** Lo que no se conoce no se envía: queda vacío. */
export const registerHistoricalSchema = z.object({
  /** Número de una serie, o el código antiguo si no encaja en ninguna. */
  number: assignNumberSchema.nullable().default(null),
  code: historicalCodeSchema.shape.code.default(null),
  referenceId: z.string().uuid(),
  area: z.enum(DISC_AREAS),
  status: z.enum(HISTORICAL_STATUSES),
  deliveredOn: z.iso.date().nullable().default(null),
  /** Solo si está retirado. */
  endedOn: z.iso.date().nullable().default(null),
  notes: z.string().trim().min(1).max(500).nullable().default(null),
});
export type RegisterHistoricalDto = z.infer<typeof registerHistoricalSchema>;

export const deliverSchema = z.object({
  /** Quien recibe el disco (Edgar). */
  recipientId: z.string().uuid(),
});
export type DeliverDto = z.infer<typeof deliverSchema>;

export const returnDiscSchema = z.object({
  /** Fecha final, obligatoria (`AAAA-MM-DD`). */
  endDate: z.iso.date(),
  /** `EXHAUSTED` = agotado, retirar; `REUSABLE` = reutilizable, vuelve a disponible. */
  outcome: z.enum(RETURN_OUTCOMES),
});
export type ReturnDiscDto = z.infer<typeof returnDiscSchema>;

export const correctNumberSchema = z.object({
  series,
  sequence: z.number().int().min(1).max(999_999),
  /** Motivo obligatorio de la corrección. */
  reason: z.string().trim().min(3).max(500),
});
export type CorrectNumberDto = z.infer<typeof correctNumberSchema>;
