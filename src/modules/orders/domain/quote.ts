import { NO_CHARGE } from './order-price.js';
import type { Authorization, Charge, ProcedureRecord } from './order.js';

/**
 * Cotización de un trabajo (Sara, 25-dic-2026): sin valor → esperando respuesta → aceptada (o el trabajo se rechaza).
 * Se calcula de lo que el trabajo ya guarda.
 */
export type QuoteStatus = 'NEEDS_VALUE' | 'AWAITING_ANSWER' | 'ACCEPTED';

/** `APPROVED`: aprobada por VANTIA sin preguntarle al cliente, con motivo. */
export const QUOTE_ANSWERS = ['ACCEPTED', 'APPROVED', 'REJECTED'] as const;
export type QuoteAnswer = (typeof QUOTE_ANSWERS)[number];

/** Lo que cambia de un trabajo al cotizarlo. */
export interface QuoteState {
  authorization: Authorization;
  charge: Charge;
}

export type QuoteResult =
  ({ ok: true } & QuoteState) | { ok: false; code: string; message: string };

const problem = (code: string, message: string): QuoteResult => ({
  ok: false,
  code,
  message,
});
const reasonRequired = () =>
  problem('QUOTE_REASON_REQUIRED', 'Escribe el motivo, de 3 a 200 caracteres.');

/** null = no se cotiza: tiene precio de lista, no tiene precio registrado o se rechazó. */
export function quoteStatusOf(work: ProcedureRecord): QuoteStatus | null {
  if (work.authorization === 'REJECTED') return null;
  const { toQuote, quoted } = work.charge ?? NO_CHARGE;
  if (toQuote || work.authorization === 'PENDING_QUOTE') {
    return quoted ? 'AWAITING_ANSWER' : 'NEEDS_VALUE';
  }
  return quoted ? 'ACCEPTED' : null;
}

/** ¿Algún trabajo espera valor o respuesta? (Los demás pueden avanzar.) */
export const hasPendingQuote = (works: ProcedureRecord[]): boolean =>
  works.some((w) => {
    const status = quoteStatusOf(w);
    return status !== null && status !== 'ACCEPTED';
  });

/** Un trabajo por cotizar espera desde que nace; los demás nacen autorizados. */
export const startingAuthorization = (
  charge: Charge | undefined,
): Authorization => (charge?.toQuote ? 'PENDING_QUOTE' : 'AUTHORIZED');

/** Escribe o corrige el valor. Si ya se había aceptado, pide motivo y vuelve a esperar, sin detener lo empezado. */
export function valueQuote(
  work: ProcedureRecord,
  input: { unitPrice: number; reason: string | null; started: boolean },
): QuoteResult {
  const status = quoteStatusOf(work);
  const charge = work.charge ?? NO_CHARGE;
  if (status === null) {
    return problem('WORK_NOT_QUOTED', 'Ese trabajo no se cotiza.');
  }
  if (status !== 'NEEDS_VALUE' && charge.unitPrice === input.unitPrice) {
    return problem('QUOTE_UNCHANGED', 'La cotización ya tiene ese valor.');
  }
  if (status === 'ACCEPTED' && input.reason === null) return reasonRequired();
  return {
    ok: true,
    authorization: input.started ? work.authorization : 'PENDING_QUOTE',
    charge: {
      ...charge,
      unitPrice: input.unitPrice,
      toQuote: true,
      quoted: true,
    },
  };
}

/** Anota la respuesta del cliente, o la aprobación de VANTIA. */
export function answerQuote(
  work: ProcedureRecord,
  input: { answer: QuoteAnswer; reason: string | null; started: boolean },
): QuoteResult {
  const status = quoteStatusOf(work);
  const charge = work.charge ?? NO_CHARGE;
  if (status === 'NEEDS_VALUE') {
    return problem(
      'QUOTE_VALUE_MISSING',
      'Escribe primero el valor de la cotización.',
    );
  }
  if (status !== 'AWAITING_ANSWER') {
    return problem(
      'QUOTE_NOT_WAITING',
      'Esa cotización no está esperando respuesta.',
    );
  }
  if (input.answer === 'REJECTED') {
    // Lo empezado no se saca del tablero por aquí: o se cambia el valor, o Camila lo rechaza desde la orden.
    return input.started
      ? problem(
          'QUOTE_ALREADY_STARTED',
          'El trabajo ya se está haciendo: cambia el valor o pídele a Camila que lo rechace.',
        )
      : { ok: true, authorization: 'REJECTED', charge };
  }
  if (input.answer === 'APPROVED' && input.reason === null) {
    return reasonRequired();
  }
  return {
    ok: true,
    authorization: 'AUTHORIZED',
    charge: { ...charge, toQuote: false },
  };
}
