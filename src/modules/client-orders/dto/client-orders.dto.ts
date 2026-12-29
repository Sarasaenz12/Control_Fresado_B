import { z } from 'zod';
import { PENDING_CASES, SCAN_USES } from '../domain/next-steps.js';
import {
  answersSchema,
  CHOSEN_METHODS,
  MAX_OBSERVATIONS,
  ORDER_PRIORITIES,
  toothSchema,
} from '../../orders/index.js';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((t) => t || null);

const itemSchema = z.object({
  productId: z.uuid(),
  teeth: z.array(toothSchema).max(32),
  /** Apoyos o servicios; en lo demás la dicen los dientes. */
  quantity: z.int().min(1).max(99).default(1),
  color: optionalText(60),
  /** Lo que respondió y no cabe en dientes ni color. */
  answers: answersSchema.nullable(),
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
  /** Lo que falta para tener el caso; null = ya va con el pedido, o no hace falta. */
  pendingCase: z.enum(PENDING_CASES).nullable(),
  /** Para qué son los STL; null = no manda, o no lo dice. */
  scanUse: z.enum(SCAN_USES).nullable().default(null),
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
