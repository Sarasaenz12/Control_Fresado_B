import { z } from 'zod';
import { PRODUCTION_STATES } from '../domain/production.js';

export const moveSchema = z.object({
  state: z.enum(PRODUCTION_STATES),
});
export type MoveDto = z.infer<typeof moveSchema>;
