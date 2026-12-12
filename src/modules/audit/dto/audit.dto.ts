import { z } from 'zod';

export const auditQuerySchema = z.object({
  actorId: z.string().uuid().optional(),
  action: z.string().min(1).max(60).optional(),
  entity: z.string().min(1).max(60).optional(),
  entityId: z.string().min(1).max(60).optional(),
  /** Día `AAAA-MM-DD` en la zona del laboratorio, inclusive. */
  from: z.string().min(1).max(10).optional(),
  to: z.string().min(1).max(10).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type AuditQueryDto = z.infer<typeof auditQuerySchema>;
