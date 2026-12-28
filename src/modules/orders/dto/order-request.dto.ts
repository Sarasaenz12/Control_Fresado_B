import { z } from 'zod';
import { CHOSEN_METHODS, MAX_OBSERVATIONS } from '../domain/order-request.js';

/** Texto opcional: vacío o solo espacios es lo mismo que no decirlo. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((t) => t || null);

export const saveRequestSchema = z.object({
  /** Indicaciones para el laboratorio; las lee también el técnico de la orden. */
  observations: optionalText(MAX_OBSERVATIONS),
  /** Medio de pago elegido por el cliente; no es un abono. */
  paymentMethod: z.enum(CHOSEN_METHODS).nullable(),
  patient: z
    .object({ name: optionalText(120), identification: optionalText(40) })
    .nullable()
    .transform((p) => (p?.name || p?.identification ? p : null)),
  /** El doctor confirmó que tiene la autorización del paciente. Obligatorio (`true`) al escribir o cambiar el paciente. */
  consent: z.boolean().default(false),
});
export type SaveRequestDto = z.infer<typeof saveRequestSchema>;

export const removeFileSchema = z.object({
  /** De 3 a 200 caracteres (lo valida el dominio). */
  reason: z.string().max(400),
});
export type RemoveFileDto = z.infer<typeof removeFileSchema>;
