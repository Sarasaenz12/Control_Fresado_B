import { z } from 'zod';

export const myOrdersQuerySchema = z.object({
  // Los parámetros de la URL llegan como texto: se convierten a número.
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
export type MyOrdersQuery = z.infer<typeof myOrdersQuerySchema>;
