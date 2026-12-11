import { z } from 'zod';

const id = z.string().uuid();
const optionalCode = z.string().trim().min(1).max(60).nullable().optional();
const optionalMinStock = z
  .number()
  .int()
  .min(0)
  .max(100_000)
  .nullable()
  .optional();

/** Medidas en milímetros: enteros dentro de un rango razonable para discos dentales. */
export const createReferenceSchema = z.object({
  materialId: id,
  brandId: id,
  discTypeId: id,
  colorId: id,
  diameter: z.number().int().min(1).max(300),
  height: z.number().int().min(1).max(100),
  minStock: optionalMinStock,
  code: optionalCode,
});
export type CreateReferenceDto = z.infer<typeof createReferenceSchema>;

/** Solo estos campos se editan; la identidad de la referencia no cambia (los demás se ignoran). */
export const updateReferenceSchema = z.object({
  minStock: optionalMinStock,
  code: optionalCode,
  active: z.boolean().optional(),
});
export type UpdateReferenceDto = z.infer<typeof updateReferenceSchema>;

export const listReferencesQuerySchema = z.object({
  materialId: id.optional(),
  brandId: id.optional(),
  discTypeId: id.optional(),
  colorId: id.optional(),
  includeInactive: z.enum(['true', 'false']).optional(),
});
export type ListReferencesQueryDto = z.infer<typeof listReferencesQuerySchema>;
