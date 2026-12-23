export const PRODUCTION_STATES = [
  'RECEIVED',
  'IN_PRODUCTION',
  'READY',
  'DELIVERED',
] as const;
export type ProductionState = (typeof PRODUCTION_STATES)[number];

export type Priority = 'NORMAL' | 'PRIME';
export type Authorization = 'AUTHORIZED' | 'PENDING_QUOTE' | 'REJECTED';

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

export type Role = 'ADMIN' | 'RECEPTION' | 'TECHNICIAN';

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
 * - Edgar (`TECHNICIAN`) y Leidy (`RECEPTION`) van y vienen entre Recibida, En producción y Lista; solo pueden entregar desde Lista, y
 *   **Entregada es final para ellos**: no la reabren.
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
    input.role !== 'ADMIN' &&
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

/** Aviso para el técnico: qué se cambió después de que empezó a hacerlo. Al moverlo de estado deja de salir. */
export const changedWhileProducing = (
  state: ProductionState,
  since: Date | undefined,
  edit: { at: Date; summary: string } | null | undefined,
): string | null =>
  state === 'IN_PRODUCTION' && since && edit && edit.at > since
    ? edit.summary
    : null;

/**
 * Tarjetas de una orden que se ven en el tablero: sin las rechazadas y, cuando ya se entregó todo, ninguna — la orden
 * pasa a «Por revisar» (Sara, 22-dic-2026). Si falta algo, lo entregado sigue a la vista.
 */
export function boardProcedures<
  T extends { authorization: Authorization; state: ProductionState },
>(procedures: T[]): T[] {
  const visible = procedures.filter((p) => p.authorization !== 'REJECTED');
  return visible.every((p) => p.state === 'DELIVERED') ? [] : visible;
}
