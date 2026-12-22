/**
 * Estados de la orden completa (Sara, grill del 22-dic-2026), aparte del estado de producción de cada procedimiento:
 * - «Falta información»: la orden espera algo (un STL, un color); el texto dice qué. Solo avisa, no bloquea nada.
 * - «Cancelada»: la orden se anula con motivo; conserva su número y se puede reabrir con motivo.
 */
export interface Cancellation {
  at: Date;
  reason: string;
  /** Quién la canceló. */
  byId: string;
}

export interface OrderStatus {
  /** Qué falta; null = no falta nada. */
  missingInfo: string | null;
  /** null = la orden no está cancelada. */
  cancellation: Cancellation | null;
}

export type StatusAction =
  'MARK_MISSING_INFO' | 'CLEAR_MISSING_INFO' | 'CANCEL' | 'REOPEN';

export interface StatusProblem {
  code:
    | 'MISSING_INFO_NOT_SET'
    | 'ORDER_CANCELLED'
    | 'ORDER_ALREADY_CANCELLED'
    | 'ORDER_NOT_CANCELLED';
  message: string;
}

const MIN_NOTE = 3;
const MAX_NOTE = 200;

/** Texto de qué falta o motivo, limpio (espacios colapsados), o null si no vale (3 a 200 caracteres). */
export function normalizeStatusNote(raw: string): string | null {
  const note = raw.replace(/\s+/g, ' ').trim();
  return note.length >= MIN_NOTE && note.length <= MAX_NOTE ? note : null;
}

/** ¿Se puede aplicar esta acción a la orden en su estado actual? El dominio no lanza errores HTTP. */
export function findStatusProblem(
  status: OrderStatus,
  action: StatusAction,
): StatusProblem | null {
  const cancelled = status.cancellation !== null;
  switch (action) {
    case 'MARK_MISSING_INFO':
      return cancelled
        ? {
            code: 'ORDER_CANCELLED',
            message:
              'La orden está cancelada: reábrela antes de marcar qué falta.',
          }
        : null;
    case 'CLEAR_MISSING_INFO':
      return status.missingInfo === null
        ? {
            code: 'MISSING_INFO_NOT_SET',
            message: 'La orden no tiene información pendiente.',
          }
        : null;
    case 'CANCEL':
      return cancelled
        ? {
            code: 'ORDER_ALREADY_CANCELLED',
            message: 'La orden ya está cancelada.',
          }
        : null;
    case 'REOPEN':
      return cancelled
        ? null
        : {
            code: 'ORDER_NOT_CANCELLED',
            message: 'La orden no está cancelada.',
          };
  }
}

/** Cómo queda registrado cada cambio en el rastro de la orden. */
export const STATUS_EVENTS = {
  MARK_MISSING_INFO: 'MISSING_INFO_MARKED',
  CLEAR_MISSING_INFO: 'MISSING_INFO_CLEARED',
  CANCEL: 'CANCELLED',
  REOPEN: 'REOPENED',
} as const satisfies Record<StatusAction, string>;
export type StatusEvent = (typeof STATUS_EVENTS)[StatusAction];

/** Quitar lo que falta no pide texto; marcarlo, cancelar y reabrir sí. */
export const needsNote = (action: StatusAction): boolean =>
  action !== 'CLEAR_MISSING_INFO';

/**
 * Estado que resulta de aplicar la acción (ya validada con findStatusProblem). Cancelar o reabrir no toca lo que
 * falta, y marcar qué falta no toca la cancelación.
 */
export function applyStatusAction(
  status: OrderStatus,
  action: StatusAction,
  change: { note: string | null; byId: string; at: Date },
): OrderStatus {
  switch (action) {
    case 'MARK_MISSING_INFO':
      return { ...status, missingInfo: change.note };
    case 'CLEAR_MISSING_INFO':
      return { ...status, missingInfo: null };
    case 'CANCEL':
      return {
        ...status,
        cancellation: {
          at: change.at,
          reason: change.note!,
          byId: change.byId,
        },
      };
    case 'REOPEN':
      return { ...status, cancellation: null };
  }
}
