import { z } from 'zod';
import { PRODUCTION_STATES } from '../domain/production.js';

export const moveSchema = z.object({
  state: z.enum(PRODUCTION_STATES),
  /** Obligatorio al reabrir una Entregada (solo Camila); opcional en los demás cambios. */
  reason: z.string().max(1000).optional(),
});
export type MoveDto = z.infer<typeof moveSchema>;
