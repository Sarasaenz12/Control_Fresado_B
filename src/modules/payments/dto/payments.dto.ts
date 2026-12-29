import { z } from 'zod';
import { isValidDay } from '../../../common/time/day-range.js';
import { PAYMENT_METHODS } from '../domain/payment.js';

export const recordPaymentSchema = z.object({
  /** Pesos. */
  amount: z.number().int().min(1).max(1_000_000_000),
  /** Día en que pagó el cliente (`AAAA-MM-DD`). */
  paidOn: z.string().refine(isValidDay, 'Fecha inválida'),
  method: z.enum(PAYMENT_METHODS),
  /** Nequi, banco o número del comprobante. Obligatoria en `OTHER`. */
  reference: z.string().max(120).optional(),
  /** Comprobante que subió el cliente: queda como el del abono. */
  clientReceiptId: z.uuid().optional(),
});
export type RecordPaymentDto = z.infer<typeof recordPaymentSchema>;

/** Motivo de anular un abono o de no aceptar un comprobante. */
export const reviewReasonSchema = z.object({
  /** Obligatorio, de 3 a 200 caracteres (lo valida el servicio). */
  reason: z.string().max(400),
});
export type ReviewReasonDto = z.infer<typeof reviewReasonSchema>;
