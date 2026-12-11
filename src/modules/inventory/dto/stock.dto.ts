import { z } from 'zod';

export const stockQuerySchema = z.object({
  materialId: z.string().uuid().optional(),
  colorId: z.string().uuid().optional(),
  /** Tamaño: diámetro y altura en milímetros. */
  diameter: z.coerce.number().int().min(1).max(300).optional(),
  height: z.coerce.number().int().min(1).max(100).optional(),
  /** `true` = solo las referencias con aviso de stock bajo. */
  onlyLow: z.enum(['true', 'false']).optional(),
});
export type StockQueryDto = z.infer<typeof stockQuerySchema>;
