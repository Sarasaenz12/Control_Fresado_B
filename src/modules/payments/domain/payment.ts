export const PAYMENT_METHODS = ['CASH', 'TRANSFER', 'CARD', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface NewPaymentInput {
  /** Pesos. */
  amount: number;
  /** Día en que pagó (`AAAA-MM-DD`). */
  paidOn: string;
  method: PaymentMethod;
  /** Nequi, banco o número del comprobante; ya limpia. */
  reference: string | null;
}

export interface PaymentProblem {
  code: string;
  message: string;
}

const pesos = (n: number) => `$${n.toLocaleString('es-CO')}`;

/**
 * ¿Se puede anotar este abono? `due` es lo que falta por pagar; null = el total puede subir (hay trabajos sin precio),
 * así que todavía no hay tope.
 */
export function findPaymentProblem(
  payment: NewPaymentInput,
  { due, today }: { due: number | null; today: string },
): PaymentProblem | null {
  if (payment.paidOn > today) {
    return {
      code: 'PAYMENT_IN_FUTURE',
      message: 'La fecha del pago no puede ser posterior a hoy.',
    };
  }
  if (payment.method === 'OTHER' && !payment.reference) {
    return {
      code: 'PAYMENT_REFERENCE_REQUIRED',
      message: 'Escribe cómo pagó.',
    };
  }
  if (due === 0) {
    return {
      code: 'ORDER_ALREADY_PAID',
      message: 'La orden ya está pagada.',
    };
  }
  if (due !== null && payment.amount > due) {
    return {
      code: 'PAYMENT_TOO_HIGH',
      message: `El abono no puede ser mayor que el saldo: ${pesos(due)}.`,
    };
  }
  return null;
}
