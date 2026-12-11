import { z } from 'zod';
import type { CatalogKind } from '../domain/catalog.js';

/** Segmento de la URL → tipo de catálogo. */
export const KIND_BY_SEGMENT = {
  materials: 'MATERIAL',
  brands: 'BRAND',
  'disc-types': 'DISC_TYPE',
  colors: 'COLOR',
  suppliers: 'SUPPLIER',
} as const satisfies Record<string, CatalogKind>;

export const kindSegmentSchema = z.enum(
  Object.keys(KIND_BY_SEGMENT) as [keyof typeof KIND_BY_SEGMENT],
);

const nameSchema = z.string().trim().min(1).max(60);

export const createItemSchema = z.object({ name: nameSchema });
export type CreateItemDto = z.infer<typeof createItemSchema>;

export const updateItemSchema = z.object({
  name: nameSchema.optional(),
  active: z.boolean().optional(),
});
export type UpdateItemDto = z.infer<typeof updateItemSchema>;

export const listQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
  includeInactive: z.enum(['true', 'false']).optional(),
});
export type ListQueryDto = z.infer<typeof listQuerySchema>;

export const idSchema = z.string().uuid();
