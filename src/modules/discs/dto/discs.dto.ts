import { z } from 'zod';
import { DISC_STATUSES } from '../domain/disc.js';
import { DISC_SERIES } from '../domain/disc-number.js';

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

export const deliverSchema = z.object({
  /** Quien recibe el disco (Edgar). */
  recipientId: z.string().uuid(),
});
export type DeliverDto = z.infer<typeof deliverSchema>;
