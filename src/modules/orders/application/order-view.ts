import { dueDay } from '../domain/due-date.js';
import { balanceOf, type OrderBalance } from '../domain/order-balance.js';
import {
  priceOrder,
  workPrice,
  type OrderPricing,
  type WorkPrice,
} from '../domain/order-price.js';
import {
  countablePieces,
  type OrderRecord,
  type ProcedureRecord,
} from '../domain/order.js';
import { describeAnswers } from '../domain/work-answers.js';
import {
  hasPendingQuote,
  quoteStatusOf,
  type QuoteStatus,
} from '../domain/quote.js';

/** Un trabajo con su precio: sin los datos internos de cómo se guarda. */
export type ProcedureView = Omit<ProcedureRecord, 'edit' | 'charge'> & {
  /** `answers` en una línea, para leer; null = nada. */
  details: string | null;
  price: WorkPrice;
  /** En qué va su cotización; null = no se cotiza. */
  quote: QuoteStatus | null;
};

/** Lo único que sale por la API de una orden. */
export interface OrderView {
  id: string;
  number: string;
  client: string;
  /** Ficha del cliente; null = solo se conoce el nombre. */
  clientId: string | null;
  /** Técnico del laboratorio; null = sin asignar. Puede ser uno ya desactivado. */
  technicianId: string | null;
  area: OrderRecord['area'];
  priority: OrderRecord['priority'];
  /** Pendiente, parcial o pagada, según sus abonos o, si aún no hay, según el formulario. Nunca bloquea. */
  paymentStatus: OrderBalance['status'];
  /** Lo pagado, lo que falta y lo que habría que devolver, en pesos. */
  balance: Omit<OrderBalance, 'status'>;
  /** Instante de recepción (ISO 8601, UTC). */
  receivedAt: string;
  /** La envió el cliente desde el catálogo. */
  fromCatalog: boolean;
  /** Fecha comprometida (`AAAA-MM-DD`): Normal 3 días hábiles, Prime 1, desde el día de recepción. */
  dueDate: string;
  procedures: ProcedureView[];
  /** Lo que se cobra: trabajos, recargo Prime, descuento y total, en pesos. */
  pricing: OrderPricing;
  /** Piezas que cuentan (sin los procedimientos rechazados). */
  countablePieces: number;
  /** Algún procedimiento espera cotización; los demás pueden avanzar. */
  pendingQuote: boolean;
  /** Qué le falta a la orden; null = nada. Solo avisa, no bloquea. */
  missingInfo: string | null;
  /** Cancelación (instante ISO 8601 y motivo); null = no está cancelada. */
  cancellation: { at: string; reason: string } | null;
}

const paymentView = (o: OrderRecord) => {
  const { status, ...balance } = balanceOf(o);
  return { paymentStatus: status, balance };
};

export const toView = (o: OrderRecord, timeZone: string): OrderView => ({
  id: o.id,
  number: o.number,
  client: o.client,
  clientId: o.clientId,
  technicianId: o.technicianId,
  area: o.area,
  priority: o.priority,
  ...paymentView(o),
  receivedAt: o.receivedAt.toISOString(),
  fromCatalog: o.fromCatalog ?? false,
  dueDate: dueDay(o.priority, o.receivedAt, timeZone),
  procedures: o.procedures.map((p) => {
    const { edit: _edit, charge: _charge, ...work } = p;
    return {
      ...work,
      details: describeAnswers(p.answers),
      price: workPrice(p),
      quote: quoteStatusOf(p),
    };
  }),
  pricing: priceOrder(o.priority, o.procedures, o.discount ?? null),
  countablePieces: countablePieces(o.procedures),
  pendingQuote: hasPendingQuote(o.procedures),
  missingInfo: o.missingInfo,
  cancellation: o.cancellation && {
    at: o.cancellation.at.toISOString(),
    reason: o.cancellation.reason,
  },
});
