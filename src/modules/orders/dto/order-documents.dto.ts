import { z } from 'zod';
import { DOCUMENT_KINDS } from '../domain/order-document.js';

/** Campo de texto que acompaña al archivo en la subida. */
export const uploadDocumentSchema = z.object({
  /** `WORK_ORDER` (orden de trabajo) o `PRICE_TICKET` (ticket de precios). */
  kind: z.enum(DOCUMENT_KINDS),
});
export type UploadDocumentDto = z.infer<typeof uploadDocumentSchema>;

export const assignDocumentSchema = z.object({
  /** Número de la orden a la que pertenece; se normaliza (`26` → `00026`, `d-1` → `D001`). */
  number: z.string().trim().min(1).max(10),
});
export type AssignDocumentDto = z.infer<typeof assignDocumentSchema>;
