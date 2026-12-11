import { z } from 'zod';
import {
  AUTHORIZATIONS,
  ORDER_AREAS,
  ORDER_PRIORITIES,
} from '../domain/order.js';

export const listOrdersQuerySchema = z.object({
  area: z.enum(ORDER_AREAS).optional(),
  priority: z.enum(ORDER_PRIORITIES).optional(),
  authorization: z.enum(AUTHORIZATIONS).optional(),
  number: z.string().trim().min(1).max(20).optional(),
  client: z.string().trim().min(1).max(100).optional(),
  // Los parámetros de la URL llegan como texto: se convierten a número.
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ListOrdersQueryDto = z.infer<typeof listOrdersQuerySchema>;
