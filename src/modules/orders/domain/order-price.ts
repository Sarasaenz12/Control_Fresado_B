import type {
  Charge,
  Discount,
  OrderPriority,
  ProcedureRecord,
} from './order.js';
import { colorsOf, type WorkAnswers } from './work-answers.js';

/** Recargo Prime sobre todos los trabajos, el mismo del Apps Script. */
export const PRIME_PERCENT = 30;

/** Sin precio registrado: las órdenes anteriores a los precios. No se inventa ninguno. */
export const NO_CHARGE: Charge = {
  unitPrice: null,
  toQuote: false,
  units: null,
  quoted: false,
};

export interface WorkPrice {
  status: 'PRICED' | 'TO_QUOTE' | 'NO_PRICE';
  units: number;
  unitPrice: number | null;
  /** Unidades por precio; null si todavía no tiene. */
  amount: number | null;
}

export interface OrderPricing {
  subtotal: number;
  prime: number;
  discount: Discount | null;
  total: number;
  /** Trabajos sin cotizar: el total puede cambiar. */
  toQuote: number;
  /** Trabajos sin precio registrado: el total no los incluye. */
  unpriced: number;
}

/** Dientes distintos escritos (dos dígitos cada uno). Un rango no se completa: «11-13» son los dos que dice. */
export const countTeeth = (teeth: string | null): number =>
  new Set(teeth?.match(/\d{2}/g)).size;

/** Se cobra por diente; si la orden no los dice, por pieza. Un trabajo bicolor, una vez por color. */
export const autoUnits = (work: {
  pieces: number;
  teeth: string | null;
  answers?: WorkAnswers | null;
}): number => (countTeeth(work.teeth) || work.pieces) * colorsOf(work.answers);

export function workPrice(work: ProcedureRecord): WorkPrice {
  const { unitPrice, toQuote, units: corrected } = work.charge ?? NO_CHARGE;
  const units = corrected ?? autoUnits(work);
  if (toQuote || work.authorization === 'PENDING_QUOTE') {
    return { status: 'TO_QUOTE', units, unitPrice, amount: null };
  }
  return unitPrice === null
    ? { status: 'NO_PRICE', units, unitPrice, amount: null }
    : { status: 'PRICED', units, unitPrice, amount: units * unitPrice };
}

/** Trabajos + Prime − descuento. El rechazado no se cobra. */
export function priceOrder(
  priority: OrderPriority,
  works: ProcedureRecord[],
  discount: Discount | null,
): OrderPricing {
  const prices = works
    .filter((w) => w.authorization !== 'REJECTED')
    .map(workPrice);
  const count = (status: WorkPrice['status']) =>
    prices.filter((p) => p.status === status).length;
  const subtotal = prices.reduce((sum, p) => sum + (p.amount ?? 0), 0);
  const prime =
    priority === 'PRIME' ? Math.round((subtotal * PRIME_PERCENT) / 100) : 0;
  return {
    subtotal,
    prime,
    discount,
    total: Math.max(subtotal + prime - (discount?.amount ?? 0), 0),
    toQuote: count('TO_QUOTE'),
    unpriced: count('NO_PRICE'),
  };
}

export const findDiscountProblem = (
  { subtotal, prime }: Pick<OrderPricing, 'subtotal' | 'prime'>,
  amount: number,
) =>
  amount > subtotal + prime
    ? {
        code: 'DISCOUNT_TOO_HIGH',
        message: 'El descuento no puede ser mayor que el valor de la orden.',
      }
    : null;
