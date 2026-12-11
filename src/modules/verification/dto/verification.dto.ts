import { z } from 'zod';

export const verifySchema = z.object({
  /** Id interno del disco (no su número). */
  discId: z.string().uuid(),
  /** Piezas fresadas válidas (la unidad es la pieza, no el diente). */
  pieces: z.number().int().min(1).max(999),
});
export type VerifyDto = z.infer<typeof verifySchema>;
