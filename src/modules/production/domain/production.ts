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

export type Role = 'ADMIN' | 'TECHNICIAN';

export interface MoveProblem {
  code:
    | 'ORDER_CANCELLED'
    | 'PROCEDURE_NOT_AUTHORIZED'
    | 'STATE_UNCHANGED'
    | 'DELIVERED_REOPEN_ADMIN_ONLY'
    | 'DELIVERY_REQUIRES_READY'
    | 'REOPEN_REASON_REQUIRED';
  message: string;
  /** `FORBIDDEN` = falta de permiso (403); `RULE` = regla de negocio (422). */
  kind: 'FORBIDDEN' | 'RULE';
}

const MIN_REASON = 3;
const MAX_REASON = 200;

/** Motivo limpio (espacios colapsados) o null si no vale (3 a 200 caracteres). */
export function normalizeMoveReason(raw: string): string | null {
  const reason = raw.replace(/\s+/g, ' ').trim();
  return reason.length >= MIN_REASON && reason.length <= MAX_REASON
    ? reason
    : null;
}

const rule = (code: MoveProblem['code'], message: string): MoveProblem => ({
  code,
  message,
  kind: 'RULE',
});

/**
 * ¿Puede este rol hacer este movimiento? (RF-041)
 * - Lo de una orden cancelada no se mueve (sale del tablero; si se reabre, vuelve donde estaba).
 * - Pendiente de cotización o rechazado no se mueve (los demás de la orden sí).
 * - Edgar (`TECHNICIAN`) va y viene entre Recibida, En producción y Lista; solo puede entregar desde Lista, y
 *   **Entregada es final para él**: no la reabre.
 * - Camila (`ADMIN`) reabre una Entregada, con motivo obligatorio.
 * El dominio no lanza errores HTTP.
 */
export function findMoveProblem(input: {
  authorization: Authorization;
  from: ProductionState;
  to: ProductionState;
  role: Role;
  /** Motivo ya normalizado, o null si no hay. */
  reason: string | null;
  orderCancelled: boolean;
}): MoveProblem | null {
  if (input.orderCancelled) {
    return rule(
      'ORDER_CANCELLED',
      'La orden está cancelada: reábrela para mover sus trabajos.',
    );
  }
  if (input.authorization !== 'AUTHORIZED') {
    return rule(
      'PROCEDURE_NOT_AUTHORIZED',
      input.authorization === 'PENDING_QUOTE'
        ? 'El procedimiento está pendiente de cotización: no se puede mover.'
        : 'El procedimiento está rechazado: no se puede mover.',
    );
  }
  if (input.from === input.to) {
    return rule('STATE_UNCHANGED', 'El procedimiento ya está en ese estado.');
  }
  if (input.from === 'DELIVERED') {
    if (input.role !== 'ADMIN') {
      return {
        code: 'DELIVERED_REOPEN_ADMIN_ONLY',
        message: 'Solo Camila puede reabrir un procedimiento entregado.',
        kind: 'FORBIDDEN',
      };
    }
    if (input.reason === null) {
      return rule(
        'REOPEN_REASON_REQUIRED',
        'Reabrir un procedimiento entregado exige un motivo (3 a 200 caracteres).',
      );
    }
  }
  if (
    input.role === 'TECHNICIAN' &&
    input.to === 'DELIVERED' &&
    input.from !== 'READY'
  ) {
    return rule(
      'DELIVERY_REQUIRES_READY',
      'Solo se entrega lo que está Listo.',
    );
  }
  return null;
}

export interface CancelProblem {
  code: 'ORDER_HAS_DELIVERIES';
  message: string;
}

/**
 * ¿Se puede cancelar la orden completa, dados los estados de sus procedimientos? Con algo ya entregado no: se
 * rechazan los pendientes (Sara, 22-dic-2026). Lo fresado sin entregar no impide cancelar.
 */
export function findCancelProblem(
  states: ProductionState[],
): CancelProblem | null {
  return states.includes('DELIVERED')
    ? {
        code: 'ORDER_HAS_DELIVERIES',
        message:
          'La orden ya tiene trabajos entregados: rechaza los pendientes en lugar de cancelarla.',
      }
    : null;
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
