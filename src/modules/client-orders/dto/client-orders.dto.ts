import { z } from 'zod';
import {
  CHOSEN_METHODS,
  MAX_OBSERVATIONS,
  ORDER_PRIORITIES,
} from '../../orders/index.js';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((t) => t || null);

/** Dientes definitivos en numeración FDI: del 11 al 18, 21 al 28, 31 al 38 y 41 al 48. */
const tooth = z
  .int()
  .refine((n) => /^[1-4][1-8]$/.test(String(n)), 'No es un número de diente.');

const itemSchema = z.object({
  productId: z.uuid(),
  teeth: z.array(tooth).max(32),
  /** Apoyos o servicios; en lo demás la dicen los dientes. */
  quantity: z.int().min(1).max(99).default(1),
  color: optionalText(60),
  details: optionalText(500),
  /** El precio por unidad que vio el cliente; null = «A cotizar». */
  price: z.int().min(0).nullable(),
});

/** Un pedido del catálogo. Pide lo mismo que el formulario de Google. */
export const sendOrderSchema = z.object({
  requestKey: z.uuid(),
  /** Cada apoyo y cada toma de color es un procedimiento aparte. */
  items: z.array(itemSchema).min(1).max(50),
  priority: z.enum(ORDER_PRIORITIES),
  observations: optionalText(MAX_OBSERVATIONS),
  paymentMethod: z.enum(CHOSEN_METHODS),
  patient: z.object({
    name: z.string().trim().min(3).max(120),
    identification: optionalText(40),
  }),
  /** El cliente declara que tiene la autorización del paciente (Ley 1581). */
  patientConsent: z.literal(true),
  /** Confirma que lo enviado es correcto y autoriza a VANTIA a validarlo. */
  accepted: z.literal(true),
});
export type SendOrderDto = z.infer<typeof sendOrderSchema>;
