/**
 * Etapa de una orden (Sara, 22-dic-2026): `PENDING` hasta que todos sus trabajos se entregan; `REVIEW` mientras Camila
 * le asocia el disco a cada pieza; `CLOSED`, solo en el historial. Se calcula, no se guarda: si se devuelve un trabajo
 * a producción o se revierte un fresado, la orden vuelve sola a la etapa que le toca.
 */
export const OPEN_STAGES = ['PENDING', 'REVIEW'] as const;
export type OpenStage = (typeof OPEN_STAGES)[number];
export type OrderStage = OpenStage | 'CLOSED';

export interface TrackedProcedure {
  authorization: 'AUTHORIZED' | 'PENDING_QUOTE' | 'REJECTED';
  /** Piezas pedidas. */
  pieces: number;
  delivered: boolean;
  /** Piezas válidas ya asociadas a un disco. */
  withDisc: number;
}

/** Los rechazados no cuentan: la orden puede cerrarse sin ellos. */
const counted = (procedures: TrackedProcedure[]) =>
  procedures.filter((p) => p.authorization !== 'REJECTED');

const isFullyDelivered = (procedures: TrackedProcedure[]) =>
  counted(procedures).every((p) => p.delivered);

export function stageOf(order: {
  cancelled: boolean;
  procedures: TrackedProcedure[];
}): OrderStage {
  if (order.cancelled) return 'CLOSED';
  if (!isFullyDelivered(order.procedures)) return 'PENDING';
  return counted(order.procedures).every((p) => p.withDisc >= p.pieces)
    ? 'CLOSED'
    : 'REVIEW';
}
