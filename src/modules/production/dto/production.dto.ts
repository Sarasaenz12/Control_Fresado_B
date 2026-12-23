import { z } from 'zod';
import { PRODUCTION_STATES } from '../domain/production.js';

export const moveSchema = z.object({
  state: z.enum(PRODUCTION_STATES),
  /** Obligatorio al reabrir una Entregada (solo Camila); opcional en los demás cambios. */
  reason: z.string().max(1000).optional(),
});
export type MoveDto = z.infer<typeof moveSchema>;

export const assignTechnicianSchema = z.object({
  technicianId: z.string().uuid(),
});
export type AssignTechnicianDto = z.infer<typeof assignTechnicianSchema>;

export const historyQuerySchema = z.object({
  /** Día `AAAA-MM-DD` en la zona horaria del laboratorio. */
  date: z.string().min(1).max(10),
  /** Solo los cambios de este usuario. */
  userId: z.string().uuid().optional(),
});
export type HistoryQueryDto = z.infer<typeof historyQuerySchema>;

export const cancelOrderSchema = z.object({
  /** Motivo de la cancelación; se limpia y debe tener de 3 a 200 caracteres (lo valida el módulo de órdenes). */
  reason: z.string().max(400),
});
export type CancelOrderDto = z.infer<typeof cancelOrderSchema>;
