import type { Cancellation } from './order-status.js';
import type { WorkAnswers } from './work-answers.js';

export const ORDER_AREAS = ['LAB', 'CLINIC'] as const;
export type OrderArea = (typeof ORDER_AREAS)[number];

export const ORDER_PRIORITIES = ['NORMAL', 'PRIME'] as const;
/**
 * Orden de la lista: `recent` = las recibidas más recientemente primero (por defecto); `urgency` = Prime primero y
 * luego las más antiguas. Dentro de una prioridad la fecha comprometida crece con la de recepción, así que `urgency`
 * equivale a ordenar por prioridad y fecha comprometida.
 */
export const ORDER_SORTS = ['recent', 'urgency'] as const;
export type OrderSort = (typeof ORDER_SORTS)[number];
export type OrderPriority = (typeof ORDER_PRIORITIES)[number];

/** Informativo: nunca autoriza ni bloquea nada. */
export const PAYMENT_STATUSES = ['PENDING', 'PARTIAL', 'PAID'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const AUTHORIZATIONS = [
  'AUTHORIZED',
  'PENDING_QUOTE',
  'REJECTED',
] as const;
export type Authorization = (typeof AUTHORIZATIONS)[number];

/** Lo que se guarda para cobrar un trabajo. Se fija el día en que se pide: el catálogo puede cambiar después. */
export interface Charge {
  /** Pesos por unidad; null = a cotizar o sin precio registrado. */
  unitPrice: number | null;
  /** No está en el catálogo o no tiene precio fijo. */
  toQuote: boolean;
  /** Cantidad a cobrar corregida a mano; null = la que se calcula de los dientes o las piezas. */
  units: number | null;
  /** El precio se escribió en una cotización; no salió de la lista. */
  quoted: boolean;
}

/** Descuento puntual de la orden. */
export interface Discount {
  /** Pesos. */
  amount: number;
  reason: string;
}

/** Un trabajo de la orden. La unidad de conteo es la pieza, no el diente. */
export interface ProcedureRecord {
  id: string;
  workType: string;
  pieces: number;
  /** Dientes tal como los dice la orden (`22,23`, `11-22`); nulo si no los dice. Nunca se completan. */
  teeth: string | null;
  /** Color tal como lo dice la orden (`VITA B3`); nulo si no lo dice. */
  color: string | null;
  /** Lo que se pregunta y no cabe en dientes ni color; null = nada. */
  answers: WorkAnswers | null;
  authorization: Authorization;
  /** Último cambio hecho mientras se producía; sin él, no lo hubo. */
  edit?: { at: Date; summary: string } | null;
  /** Lo que se cobra por él; sin esto, no tiene precio registrado. */
  charge?: Charge | null;
}

export interface OrderRecord {
  id: string;
  /** Único, ya normalizado: `00026` o, con letra del tipo de cliente, `D001` / `T001`. */
  number: string;
  /** Nombre del cliente cuando se creó la orden. */
  client: string;
  /** Ficha del cliente; null = solo se conoce el nombre (órdenes viejas y del Sheet). */
  clientId: string | null;
  /** Técnico del laboratorio que la hace; null = sin asignar. */
  technicianId: string | null;
  area: OrderArea;
  priority: OrderPriority;
  /** Lo que dice el formulario; null = no informado. Con abonos en Vantia manda el saldo (`balanceOf`). */
  paymentStatus: PaymentStatus | null;
  /** Suma de los abonos vigentes, en pesos; sin ella, no hay. */
  paid?: number;
  receivedAt: Date;
  /** La envió el cliente desde el catálogo. */
  fromCatalog?: boolean;
  /** Qué le falta a la orden; null = nada. Solo avisa. */
  missingInfo: string | null;
  /** null = no está cancelada. */
  cancellation: Cancellation | null;
  /** Descuento puntual sobre el total; sin él, no hay. */
  discount?: Discount | null;
  procedures: ProcedureRecord[];
}

/** Piezas que cuentan en la orden: el rechazado sale del conteo; el pendiente sigue esperado. */
export function countablePieces(procedures: ProcedureRecord[]): number {
  return procedures
    .filter((p) => p.authorization !== 'REJECTED')
    .reduce((total, p) => total + p.pieces, 0);
}
