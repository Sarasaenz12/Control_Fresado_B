export type Area = 'LAB' | 'CLINIC';
export type DiscSeriesCode = 'NUMERIC' | 'PM' | 'J';
export type Authorization = 'AUTHORIZED' | 'PENDING_QUOTE' | 'REJECTED';

/**
 * Para quién se pidió el disco. Hoy se deduce de la serie: `J` son los discos de la clínica y las demás series
 * son de laboratorio (supuesto de `docs/discos.md`, por confirmar con Sara). Sin número no se sabe: null.
 */
export function discAreaOf(series: DiscSeriesCode | null): Area | null {
  if (series === null) return null;
  return series === 'J' ? 'CLINIC' : 'LAB';
}

/** Advertencia (nunca bloqueo) cuando el disco era de un área y el trabajo de la otra. */
export function areaWarning(discArea: Area | null, orderArea: Area): boolean {
  return discArea !== null && discArea !== orderArea;
}

export interface VerificationProblem {
  code:
    | 'PROCEDURE_NOT_VERIFIABLE'
    | 'DISC_NOT_DELIVERED'
    | 'DISC_REPEATED'
    | 'MILLED_IN_FUTURE';
  message: string;
}

/**
 * ¿Se puede confirmar este fresado? Un procedimiento pendiente de cotización o rechazado no se verifica, y el disco
 * debe haber salido a producción (un disco que nunca se entregó no pudo fresar nada). El dominio no lanza errores HTTP.
 */
export function findVerificationProblem(input: {
  authorization: Authorization;
  everDelivered: boolean;
}): VerificationProblem | null {
  if (input.authorization !== 'AUTHORIZED') {
    return {
      code: 'PROCEDURE_NOT_VERIFIABLE',
      message:
        input.authorization === 'PENDING_QUOTE'
          ? 'El procedimiento está pendiente de cotización: no se puede verificar.'
          : 'El procedimiento está rechazado: no se puede verificar.',
    };
  }
  if (!input.everDelivered) {
    return {
      code: 'DISC_NOT_DELIVERED',
      message: 'Ese disco nunca se entregó a producción.',
    };
  }
  return null;
}

/** En lo que se registra junto, cada disco va una sola vez: sus piezas van en una fila. */
export function findRepeatedDisc(
  discIds: string[],
): VerificationProblem | null {
  if (new Set(discIds).size === discIds.length) return null;
  return {
    code: 'DISC_REPEATED',
    message: 'Hay un disco repetido: suma sus piezas en una sola fila.',
  };
}

/** El día real de fresado ya pasó o es hoy. Los días son del laboratorio (`AAAA-MM-DD`); nulo = no se sabe. */
export function findFutureMilling(
  milledOn: string | null,
  today: string,
): VerificationProblem | null {
  if (milledOn === null || milledOn <= today) return null;
  return {
    code: 'MILLED_IN_FUTURE',
    message: 'La fecha de fresado no puede ser posterior a hoy.',
  };
}
