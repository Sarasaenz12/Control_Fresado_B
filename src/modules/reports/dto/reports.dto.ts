import { z } from 'zod';

/** Días `AAAA-MM-DD` del laboratorio, ambos incluidos; el servicio valida que sean días reales. */
export const consolidatedQuerySchema = z.object({
  from: z.string().min(1).max(10),
  to: z.string().min(1).max(10),
});
export type ConsolidatedQueryDto = z.infer<typeof consolidatedQuerySchema>;
