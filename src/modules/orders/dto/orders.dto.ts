import { z } from 'zod';
import { MAX_WORKS } from '../application/orders.service.js';
import { QUOTE_FILTERS } from '../application/order-repository.js';
import {
  COLOR_PENDING,
  IMPLANT_INFO,
  MOUNTINGS,
} from '../domain/work-answers.js';
import { QUOTE_ANSWERS } from '../domain/quote.js';
import {
  AUTHORIZATIONS,
  ORDER_AREAS,
  ORDER_PRIORITIES,
  ORDER_SORTS,
} from '../domain/order.js';

export const listOrdersQuerySchema = z.object({
  area: z.enum(ORDER_AREAS).optional(),
  priority: z.enum(ORDER_PRIORITIES).optional(),
  authorization: z.enum(AUTHORIZATIONS).optional(),
  /** `WAITING`: con trabajos que esperan valor o respuesta de su cotización. */
  quote: z.enum(QUOTE_FILTERS).optional(),
  number: z.string().trim().min(1).max(20).optional(),
  client: z.string().trim().min(1).max(100).optional(),
  /** Ficha del cliente: sus órdenes. */
  clientId: z.string().uuid().optional(),
  /** Días de recepción (`AAAA-MM-DD`, hora del laboratorio), los dos incluidos. */
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  sort: z.enum(ORDER_SORTS).default('recent'),
  // Los parámetros de la URL llegan como texto: se convierten a número.
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ListOrdersQueryDto = z.infer<typeof listOrdersQuerySchema>;

/** Dientes definitivos en numeración FDI: del 11 al 18, 21 al 28, 31 al 38 y 41 al 48. */
export const toothSchema = z
  .int()
  .refine((n) => /^[1-4][1-8]$/.test(String(n)), 'No es un número de diente.');

/** Lo que se pregunta del trabajo y no cabe en dientes ni color. Todo es opcional. */
export const answersSchema = z.object({
  /** Va sobre diente, sobre implante o unos y otros (`BOTH`). */
  mounting: z.enum(MOUNTINGS).optional(),
  /** Solo con `BOTH`: cuáles van sobre implante. */
  implantTeeth: z.array(toothSchema).max(32).optional(),
  /** Falta el color: lo dice el cliente (`CLIENT`) o lo toma VANTIA. Con color no se guarda. */
  colorPending: z.enum(COLOR_PENDING).optional(),
  anodizing: z.string().trim().max(60).optional(),
  /** Bicolor: el otro color. Cada color se cobra. */
  secondAnodizing: z.string().trim().max(60).optional(),
  /** Información del implante: archivos (`DIGITAL`) o modelos con análogos (`ANALOG`). */
  implantInfo: z.enum(IMPLANT_INFO).optional(),
  /** Referencia del scan body. */
  scanBody: z.string().trim().max(100).optional(),
  /** Cuántos van se define en el diseño: queda a cotizar. */
  waitsForDesign: z.boolean().optional(),
  /** Hora del laboratorio, sin zona: `2027-01-15T09:00`. */
  preferredDate: z.iso.datetime({ local: true, precision: -1 }).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const workSchema = z.object({
  /** Largo del nombre de un producto: los procedimientos salen del catálogo. */
  workType: z.string().trim().min(1).max(120),
  /** Unidad = pieza fresada, no diente. */
  pieces: z.number().int().min(1).max(999),
  /** Dientes como los dice la orden (`22,23`); opcional, no se completan. */
  teeth: z.string().trim().min(1).max(120).optional(),
  color: z.string().trim().min(1).max(60).optional(),
  answers: answersSchema.nullable().optional(),
});
export type WorkDto = z.infer<typeof workSchema>;

export const createOrderSchema = z
  .object({
    /** Se escribe como llega en la orden; se normaliza a 5 dígitos (`26` → `00026`). */
    number: z.string().trim().min(1).max(10),
    /** Cliente elegido de la lista. Va este o `client`, exactamente uno. */
    clientId: z.string().uuid().optional(),
    /** Nombre escrito, sin ficha de cliente. */
    client: z.string().trim().min(1).max(100).optional(),
    /** Obligatoria y sin valor por defecto: Camila elige laboratorio o clínica. */
    area: z.enum(ORDER_AREAS),
    priority: z.enum(ORDER_PRIORITIES).optional(),
    procedures: z.array(workSchema).min(1).max(MAX_WORKS),
  })
  .refine((o) => (o.clientId === undefined) !== (o.client === undefined), {
    message: 'Elige un cliente de la lista o escribe su nombre (solo uno).',
    path: ['clientId'],
  });
export type CreateOrderDto = z.infer<typeof createOrderSchema>;

export const setAuthorizationSchema = z.object({
  /** `AUTHORIZED`, `PENDING_QUOTE` (espera cotización) o `REJECTED` (sale del conteo). */
  authorization: z.enum(AUTHORIZATIONS),
});
export type SetAuthorizationDto = z.infer<typeof setAuthorizationSchema>;

export const setClientSchema = z.object({ clientId: z.string().uuid() });
export type SetClientDto = z.infer<typeof setClientSchema>;

export const setUnitsSchema = z.object({
  /** Cantidad a cobrar; `null` = la que calcula Vantia (dientes o piezas). */
  units: z.number().int().min(1).max(999).nullable(),
});
export type SetUnitsDto = z.infer<typeof setUnitsSchema>;

export const setPriceSchema = z.object({
  /** Pesos por unidad, sin recargo Prime. */
  unitPrice: z.number().int().min(1).max(1_000_000_000),
});
export type SetPriceDto = z.infer<typeof setPriceSchema>;

/** Opcional; el dominio dice cuándo hace falta y exige de 3 a 200 caracteres. */
const quoteReason = z.string().max(400).optional();

export const setQuoteSchema = z.object({
  /** Pesos por unidad, sin recargo Prime. */
  unitPrice: z.number().int().min(1).max(1_000_000_000),
  /** Obligatorio si la cotización ya se había aceptado. */
  reason: quoteReason,
});
export type SetQuoteDto = z.infer<typeof setQuoteSchema>;

export const answerQuoteSchema = z.object({
  /** `ACCEPTED` o `REJECTED` por el cliente; `APPROVED` = VANTIA la aprueba sin preguntarle. */
  answer: z.enum(QUOTE_ANSWERS),
  /** Obligatorio en `APPROVED`. */
  reason: quoteReason,
});
export type AnswerQuoteDto = z.infer<typeof answerQuoteSchema>;

export const setDiscountSchema = z.object({
  /** Pesos, sobre el total de la orden. */
  amount: z.number().int().min(1).max(1_000_000_000),
  /** Obligatorio, de 3 a 200 caracteres (lo valida el dominio). */
  reason: z.string().max(400),
});
export type SetDiscountDto = z.infer<typeof setDiscountSchema>;

export const changeAreaSchema = z.object({
  /** `LAB` o `CLINIC`. */
  area: z.enum(ORDER_AREAS),
});
export type ChangeAreaDto = z.infer<typeof changeAreaSchema>;

export const statusNoteSchema = z.object({
  /** Qué falta, o el motivo de reabrir; se limpia y debe tener de 3 a 200 caracteres (lo valida el dominio). */
  note: z.string().max(400),
});
export type StatusNoteDto = z.infer<typeof statusNoteSchema>;
