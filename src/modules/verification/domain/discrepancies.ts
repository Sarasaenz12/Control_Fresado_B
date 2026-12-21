import type { Authorization } from './verification.js';

export interface ProcedureInput {
  id: string;
  workType: string;
  /** Piezas pedidas. */
  pieces: number;
  authorization: Authorization;
}

/** Una verificación ya confirmada (una pieza fresada válida por disco). */
export interface VerifiedInput {
  procedureId: string;
  pieces: number;
}

/** Un reproceso: se rehízo una pieza ya verificada. Suma a las piezas físicas, nunca a las válidas. */
export interface ReprocessInput {
  procedureId: string;
  pieces: number;
}

export type LineStatus =
  'PENDING' | 'VERIFIED' | 'DISCREPANCY' | 'PENDING_QUOTE' | 'REJECTED';

export type OrderVerificationStatus =
  'PENDING' | 'PARTIAL' | 'DISCREPANCIES' | 'COMPLETE' | 'NOT_REQUIRED';

export interface LineAssessment {
  procedureId: string;
  workType: string;
  requested: number;
  /** Piezas fresadas válidas confirmadas (suma de los discos). */
  valid: number;
  /** Piezas rehechas (reprocesos): no cuentan como válidas. */
  reprocessed: number;
  /** `valid - requested`: negativo = faltan, positivo = sobran. */
  difference: number;
  status: LineStatus;
  discrepancy: 'SHORTAGE' | 'EXCESS' | null;
}

export interface OrderAssessment {
  status: OrderVerificationStatus;
  lines: LineAssessment[];
  progress: {
    /** Piezas pedidas sin contar los procedimientos rechazados. */
    requested: number;
    valid: number;
    /** Piezas fabricadas en total: válidas + reprocesadas (de los procedimientos que cuentan). */
    physical: number;
    verifiedLines: number;
    /** Procedimientos autorizados (los que se pueden verificar). */
    totalLines: number;
    pendingQuoteLines: number;
    percent: number;
  };
}

function assessLine(
  procedure: ProcedureInput,
  verified: VerifiedInput[],
  reprocesses: ReprocessInput[],
): LineAssessment {
  const valid = verified
    .filter((v) => v.procedureId === procedure.id)
    .reduce((total, v) => total + v.pieces, 0);
  const reprocessed = reprocesses
    .filter((r) => r.procedureId === procedure.id)
    .reduce((total, r) => total + r.pieces, 0);
  const hasVerification = verified.some((v) => v.procedureId === procedure.id);
  const difference = valid - procedure.pieces;
  const base = {
    procedureId: procedure.id,
    workType: procedure.workType,
    requested: procedure.pieces,
    valid,
    reprocessed,
    difference,
  };

  // Pendiente de cotización y rechazado no se verifican ni generan discrepancia (RF-011).
  if (procedure.authorization === 'REJECTED')
    return { ...base, status: 'REJECTED', discrepancy: null };
  if (procedure.authorization === 'PENDING_QUOTE')
    return { ...base, status: 'PENDING_QUOTE', discrepancy: null };
  if (!hasVerification)
    return { ...base, status: 'PENDING', discrepancy: null };
  if (difference === 0)
    return { ...base, status: 'VERIFIED', discrepancy: null };
  return {
    ...base,
    status: 'DISCREPANCY',
    discrepancy: difference < 0 ? 'SHORTAGE' : 'EXCESS',
  };
}

/**
 * Compara lo pedido con lo fresado por procedimiento y deriva el estado de la orden (RF-011, RF-013). Pura y sin
 * persistencia: la discrepancia es siempre un cálculo sobre las verificaciones actuales, así que se corrige sola
 * cuando se agrega la pieza que faltaba. Los rechazados no cuentan para el avance y la orden puede cerrarse sin ellos.
 */
export function assessOrder(
  procedures: ProcedureInput[],
  verified: VerifiedInput[],
  reprocesses: ReprocessInput[] = [],
): OrderAssessment {
  const lines = procedures.map((p) => assessLine(p, verified, reprocesses));
  const count = (status: LineStatus) =>
    lines.filter((l) => l.status === status).length;

  const verifiedLines = count('VERIFIED');
  const toMill = count('PENDING') + verifiedLines + count('DISCREPANCY');
  const pendingQuoteLines = count('PENDING_QUOTE');

  let status: OrderVerificationStatus;
  if (lines.every((l) => l.status === 'REJECTED')) status = 'NOT_REQUIRED';
  else if (count('DISCREPANCY') > 0) status = 'DISCREPANCIES';
  else if (pendingQuoteLines === 0 && toMill > 0 && verifiedLines === toMill)
    status = 'COMPLETE';
  else if (verifiedLines > 0) status = 'PARTIAL';
  else status = 'PENDING';

  const counted = lines.filter((l) => l.status !== 'REJECTED');
  return {
    status,
    lines,
    progress: {
      requested: counted.reduce((total, l) => total + l.requested, 0),
      valid: counted
        .filter((l) => l.status !== 'PENDING_QUOTE')
        .reduce((total, l) => total + l.valid, 0),
      physical: counted
        .filter((l) => l.status !== 'PENDING_QUOTE')
        .reduce((total, l) => total + l.valid + l.reprocessed, 0),
      verifiedLines,
      totalLines: toMill,
      pendingQuoteLines,
      percent: toMill === 0 ? 100 : Math.round((verifiedLines / toMill) * 100),
    },
  };
}

/** Lo que se guarda de una línea antes y después de un cambio de discrepancia. */
export interface DiscrepancySnapshot {
  discrepancy: LineAssessment['discrepancy'];
  requested: number;
  valid: number;
  difference: number;
}

/** Un cambio de discrepancia de un procedimiento, para dejarlo en el historial (la discrepancia no se guarda). */
export interface DiscrepancyChange {
  action: 'DISCREPANCY_DETECTED' | 'DISCREPANCY_RESOLVED';
  procedureId: string;
  before: DiscrepancySnapshot;
  after: DiscrepancySnapshot;
}

const snapshot = (l: LineAssessment): DiscrepancySnapshot => ({
  discrepancy: l.discrepancy,
  requested: l.requested,
  valid: l.valid,
  difference: l.difference,
});

/**
 * Compara la línea antes y después de un cambio: si la discrepancia desapareció, se resolvió sola; si apareció o pasó
 * de faltar a sobrar, se detectó. Si sigue igual (sigue faltando, o sigue bien), no hay nada que registrar.
 */
export function discrepancyChange(
  before: LineAssessment,
  after: LineAssessment,
): DiscrepancyChange | null {
  if (before.discrepancy === after.discrepancy) return null;
  return {
    action:
      after.discrepancy === null
        ? 'DISCREPANCY_RESOLVED'
        : 'DISCREPANCY_DETECTED',
    procedureId: after.procedureId,
    before: snapshot(before),
    after: snapshot(after),
  };
}
