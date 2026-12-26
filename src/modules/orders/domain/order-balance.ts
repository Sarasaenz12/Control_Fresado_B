import { priceOrder } from './order-price.js';
import type { OrderRecord, PaymentStatus } from './order.js';

/** Lo pagado y lo que falta de una orden, en pesos. */
export interface OrderBalance {
  /** Suma de los abonos vigentes. */
  paid: number;
  /** Lo que falta por pagar del total conocido. */
  due: number;
  /** Lo que falta para llegar a la mitad del total. Solo avisa: nunca frena la producción. */
  toHalf: number;
  /** Lo que hay que devolverle al cliente: abonó de más o la orden se canceló. */
  toReturn: number;
  /** false = hay trabajos sin cotizar o sin precio: el total todavía puede subir. */
  totalIsFinal: boolean;
  status: PaymentStatus;
  /** El estado lo dice el formulario: todavía no hay abonos en Vantia. */
  reported: boolean;
}

export function balanceOf(order: OrderRecord): OrderBalance {
  const pricing = priceOrder(
    order.priority,
    order.procedures,
    order.discount ?? null,
  );
  const paid = order.paid ?? 0;
  const { total } = pricing;
  const totalIsFinal = pricing.toQuote === 0 && pricing.unpriced === 0;
  if (order.cancellation) {
    return {
      paid,
      due: 0,
      toHalf: 0,
      toReturn: paid,
      totalIsFinal,
      status: paid > 0 ? 'PARTIAL' : (order.paymentStatus ?? 'PENDING'),
      reported: paid === 0 && order.paymentStatus !== null,
    };
  }
  // Sin abonos en Vantia vale lo que diga el formulario; con el primero, manda Vantia.
  const reported = paid === 0 && order.paymentStatus !== null;
  const settled = totalIsFinal && paid >= total;
  const calculated: PaymentStatus = settled
    ? 'PAID'
    : paid > 0
      ? 'PARTIAL'
      : 'PENDING';
  const status = reported ? order.paymentStatus! : calculated;
  return {
    paid,
    due: Math.max(total - paid, 0),
    // Si el formulario ya reporta un pago, no se sabe de cuánto: no se reclama la mitad.
    toHalf:
      reported && status !== 'PENDING'
        ? 0
        : Math.max(Math.ceil(total / 2) - paid, 0),
    toReturn: totalIsFinal ? Math.max(paid - total, 0) : 0,
    totalIsFinal,
    status,
    reported,
  };
}
