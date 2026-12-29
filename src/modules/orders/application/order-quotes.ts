import type { QuoteAnswer } from '../domain/quote.js';

/** Qué trabajo se cotiza, quién y si ya se está haciendo (lo sabe producción). */
export interface QuoteTarget {
  orderId: string;
  procedureId: string;
  started: boolean;
  /** null = responde el cliente desde el catálogo. */
  changedById: string | null;
}

/**
 * API pública para cotizar un trabajo desde quien sabe si ya se empezó (order-tracking). Valida, guarda y deja el rastro.
 */
export abstract class OrderQuotes {
  abstract setValue(
    target: QuoteTarget,
    input: { unitPrice: number; reason?: string },
  ): Promise<unknown>;
  abstract answer(
    target: QuoteTarget,
    input: { answer: QuoteAnswer; reason?: string },
  ): Promise<unknown>;
}
