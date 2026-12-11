import { z } from 'zod';

const blockMapping = z.object({
  materialId: z.string().uuid(),
  brandId: z.string().uuid(),
  discTypeId: z.string().uuid(),
});

/**
 * Los campos de texto del formulario multipart: `date`, `mappings` (JSON por título de tabla) y,
 * para aplicar, `confirm=true`.
 */
export const previewImportSchema = z.object({
  date: z.iso.date(),
  mappings: z
    .string()
    .transform((raw, ctx) => {
      try {
        return JSON.parse(raw) as unknown;
      } catch {
        ctx.addIssue({
          code: 'custom',
          message: 'mappings debe ser JSON válido',
        });
        return z.NEVER;
      }
    })
    .pipe(z.record(z.string().min(1).max(100), blockMapping)),
});
export type PreviewImportDto = z.infer<typeof previewImportSchema>;

export const applyImportSchema = previewImportSchema.extend({
  /** Confirmación explícita: sin ella no se escribe nada. */
  confirm: z.literal('true'),
});
export type ApplyImportDto = z.infer<typeof applyImportSchema>;
