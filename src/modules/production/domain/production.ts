export const PRODUCTION_STATES = [
  'RECEIVED',
  'IN_PRODUCTION',
  'READY',
  'DELIVERED',
] as const;
export type ProductionState = (typeof PRODUCTION_STATES)[number];

export type Priority = 'NORMAL' | 'PRIME';
export type Authorization = 'AUTHORIZED' | 'PENDING_QUOTE' | 'REJECTED';

/** Días que una tarjeta Entregada sigue en el tablero antes de salir (sigue en el historial). */
export const DELIVERED_VISIBLE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface CardOrder {
  priority: Priority;
  receivedAt: Date;
  orderNumber: string;
  workType: string;
}

/** Orden del tablero: Prime primero; dentro de cada prioridad, la orden más antigua primero. */
export function compareCards(a: CardOrder, b: CardOrder): number {
  const rank = (p: Priority) => (p === 'PRIME' ? 0 : 1);
  return (
    rank(a.priority) - rank(b.priority) ||
    a.receivedAt.getTime() - b.receivedAt.getTime() ||
    a.orderNumber.localeCompare(b.orderNumber) ||
    a.workType.localeCompare(b.workType)
  );
}

export interface MoveProblem {
  code: 'PROCEDURE_NOT_AUTHORIZED' | 'STATE_UNCHANGED';
  message: string;
}

/**
 * ¿Puede moverse este procedimiento? Un procedimiento pendiente de cotización o rechazado no avanza (los demás de
 * la orden sí). El dominio no lanza errores HTTP.
 */
export function findMoveProblem(input: {
  authorization: Authorization;
  from: ProductionState;
  to: ProductionState;
}): MoveProblem | null {
  if (input.authorization !== 'AUTHORIZED') {
    return {
      code: 'PROCEDURE_NOT_AUTHORIZED',
      message:
        input.authorization === 'PENDING_QUOTE'
          ? 'El procedimiento está pendiente de cotización: no se puede mover.'
          : 'El procedimiento está rechazado: no se puede mover.',
    };
  }
  if (input.from === input.to) {
    return {
      code: 'STATE_UNCHANGED',
      message: 'El procedimiento ya está en ese estado.',
    };
  }
  return null;
}

/** El rechazado no sale en el tablero; el Entregado sale pasados `DELIVERED_VISIBLE_DAYS` días. */
export function isVisibleOnBoard(
  card: {
    authorization: Authorization;
    state: ProductionState;
    updatedAt: Date | null;
  },
  now: Date,
): boolean {
  if (card.authorization === 'REJECTED') return false;
  if (card.state === 'DELIVERED' && card.updatedAt) {
    return (
      now.getTime() - card.updatedAt.getTime() <=
      DELIVERED_VISIBLE_DAYS * DAY_MS
    );
  }
  return true;
}
