import { z } from 'zod';

/** Días `AAAA-MM-DD` del laboratorio, ambos incluidos; el servicio valida que sean días reales. */
export const consolidatedQuerySchema = z.object({
  from: z.string().min(1).max(10),
  to: z.string().min(1).max(10),
});
export type ConsolidatedQueryDto = z.infer<typeof consolidatedQuerySchema>;

const filters = {
  materialId: z.string().uuid().optional(),
  referenceId: z.string().uuid().optional(),
};

/** Existencias y discos en uso: sin fechas (son lo de ahora). */
export const stateQuerySchema = z.object(filters);
export type StateQueryDto = z.infer<typeof stateQuerySchema>;

/** Movimientos, tiempos de uso y compras: un periodo de días del laboratorio (ambos incluidos). */
export const periodQuerySchema = z.object({
  from: z.string().min(1).max(10),
  to: z.string().min(1).max(10),
  ...filters,
});
export type PeriodQueryDto = z.infer<typeof periodQuerySchema>;
