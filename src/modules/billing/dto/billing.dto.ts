import { z } from 'zod';

const optionalText = (max: number) =>
  z.string().trim().max(max).nullable().default(null);

export const labProfileSchema = z.object({
  name: z.string().trim().min(1).max(60),
  phone: optionalText(40),
  email: optionalText(120),
  address: optionalText(160),
  /** Nota al pie de la factura del cliente. */
  footerNote: optionalText(300),
  /** Llave o cuenta para transferir. */
  transferKey: optionalText(120),
});
export type LabProfileDto = z.infer<typeof labProfileSchema>;
