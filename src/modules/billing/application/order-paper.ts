import type { ClientSummary } from '../../clients/index.js';
import {
  describeAnswers,
  dueDay,
  priceOrder,
  workPrice,
  type OrderPricing,
  type OrderRecord,
  type WorkPrice,
} from '../../orders/index.js';
import { localDay } from '../../../common/time/day-range.js';

export interface PaperWork {
  name: string;
  teeth: string | null;
  color: string | null;
  /** Lo que el cliente respondió en el catálogo; solo sale en la orden de trabajo. */
  details?: string | null;
  pieces: number;
  price: WorkPrice;
}

/** Lo que los papeles saben de una orden. Nunca lleva datos del paciente. */
export interface OrderPaper {
  number: string;
  /** Días (`AAAA-MM-DD`) en la zona del laboratorio. */
  receivedOn: string;
  dueOn: string;
  priority: OrderRecord['priority'];
  client: {
    name: string;
    code: string | null;
    address: string | null;
    phone: string | null;
  };
  works: PaperWork[];
  pricing: OrderPricing;
  /** Hay trabajos sin precio: el total puede cambiar. */
  mayChange: boolean;
}

/** El nombre es el que quedó en la orden; lo demás, lo que diga hoy la ficha. Lo rechazado no se hace ni se cobra. */
export function orderPaper(
  order: OrderRecord,
  client: ClientSummary | null,
  timeZone: string,
): OrderPaper {
  const pricing = priceOrder(
    order.priority,
    order.procedures,
    order.discount ?? null,
  );
  return {
    number: order.number,
    receivedOn: localDay(order.receivedAt, timeZone),
    dueOn: dueDay(order.priority, order.receivedAt, timeZone),
    priority: order.priority,
    client: {
      name: order.client,
      code: client?.code ?? null,
      address: client?.address ?? null,
      phone: client?.phone ?? null,
    },
    works: order.procedures
      .filter((p) => p.authorization !== 'REJECTED')
      .map((p) => ({
        name: p.workType,
        teeth: p.teeth,
        color: p.color,
        details: describeAnswers(p.answers),
        pieces: p.pieces,
        price: workPrice(p),
      })),
    pricing,
    mayChange: pricing.toQuote + pricing.unpriced > 0,
  };
}
