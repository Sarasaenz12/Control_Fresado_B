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

const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/**
 * La fecha final (`AAAA-MM-DD`) no puede ser anterior al día de la entrega ni posterior a hoy.
 * Se tolera un día de más por la zona horaria (el servidor cuenta en UTC). Devuelve el problema o null.
 */
export function findReturnDateProblem(
  endDate: string,
  deliveredAt: Date,
  now: Date,
): ReturnDateProblem | null {
  if (endDate < dayOf(deliveredAt)) {
    return {
      code: 'END_DATE_BEFORE_DELIVERY',
      message: 'La fecha final no puede ser anterior a la entrega.',
    };
  }
  if (endDate > dayOf(new Date(now.getTime() + DAY_MS))) {
    return {
      code: 'END_DATE_IN_FUTURE',
      message: 'La fecha final no puede estar en el futuro.',
    };
  }
  return null;
}
