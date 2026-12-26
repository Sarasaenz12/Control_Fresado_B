import type { DiscStatus } from './disc.js';

/** Resultado de una devolución: Camila elige. No se estima cuánto material queda (fuera de V1). */
export const RETURN_OUTCOMES = ['EXHAUSTED', 'REUSABLE'] as const;
export type ReturnOutcome = (typeof RETURN_OUTCOMES)[number];

/** Agotado → retirado (no vuelve a existencias); reutilizable → vuelve a disponible con el mismo número. */
export function statusAfterReturn(outcome: ReturnOutcome): DiscStatus {
  return outcome === 'EXHAUSTED' ? 'RETIRED' : 'AVAILABLE';
}

export interface ReturnDateProblem {
  code: 'END_DATE_BEFORE_DELIVERY' | 'END_DATE_IN_FUTURE';
  message: string;
}

/**
 * La fecha final no puede ser anterior al día de la entrega ni posterior a hoy. Los tres son días del laboratorio
 * (`AAAA-MM-DD`), no de UTC: de noche en Bogotá, en UTC ya es el día siguiente. Devuelve el problema o null.
 */
export function findReturnDateProblem(
  endDate: string,
  /** Nulo si no se conoce (disco histórico). */
  deliveredOn: string | null,
  today: string,
): ReturnDateProblem | null {
  if (deliveredOn !== null && endDate < deliveredOn) {
    return {
      code: 'END_DATE_BEFORE_DELIVERY',
      message: 'La fecha final no puede ser anterior a la entrega.',
    };
  }
  if (endDate > today) {
    return {
      code: 'END_DATE_IN_FUTURE',
      message: 'La fecha final no puede estar en el futuro.',
    };
  }
  return null;
}
