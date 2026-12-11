import { z } from 'zod';

/** Tope por línea: evita ingresos absurdos que crearían miles de discos de golpe. */
const MAX_QUANTITY_PER_LINE = 1000;

export const createIntakeSchema = z.object({
  /** Nombre del proveedor; si es nuevo se agrega al catálogo. */
  supplier: z.string().trim().min(1).max(60),
  invoiceNumber: z.string().trim().min(1).max(40),
  /** Día de la compra, `AAAA-MM-DD`. */
  date: z.iso.date(),
  items: z
    .array(
      z.object({
        referenceId: z.string().uuid(),
        quantity: z.number().int().min(1).max(MAX_QUANTITY_PER_LINE),
      }),
    )
    .min(1),
});
export type CreateIntakeDto = z.infer<typeof createIntakeSchema>;
