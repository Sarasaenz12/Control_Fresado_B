/** Un disco histórico ya salió de bodega: está en uso o retirado, nunca disponible (no suma existencias). */
export const HISTORICAL_STATUSES = ['IN_USE', 'RETIRED'] as const;
export type HistoricalStatus = (typeof HISTORICAL_STATUSES)[number];

export const DISC_AREAS = ['LAB', 'CLINIC'] as const;
export type DiscArea = (typeof DISC_AREAS)[number];

/** Lo que se conoce de su vida antes de Vantia; los días (`AAAA-MM-DD`) que no se saben quedan nulos. */
export interface HistoricalInfo {
  area: DiscArea;
  deliveredOn: string | null;
  endedOn: string | null;
  notes: string | null;
}

/** Las fechas son opcionales, pero las que se escriban deben tener sentido. Devuelve el problema o null. */
export function findHistoricalDatesProblem(
  status: HistoricalStatus,
  { deliveredOn, endedOn }: Pick<HistoricalInfo, 'deliveredOn' | 'endedOn'>,
  today: string,
): { code: string; message: string } | null {
  if (status === 'IN_USE' && endedOn !== null) {
    return {
      code: 'END_DATE_NOT_ALLOWED',
      message: 'Un disco en uso no tiene fecha final.',
    };
  }
  if ((deliveredOn ?? '') > today || (endedOn ?? '') > today) {
    return {
      code: 'DATE_IN_FUTURE',
      message: 'Las fechas no pueden estar en el futuro.',
    };
  }
  if (deliveredOn !== null && endedOn !== null && endedOn < deliveredOn) {
    return {
      code: 'END_DATE_BEFORE_DELIVERY',
      message: 'La fecha final no puede ser anterior a la entrega.',
    };
  }
  return null;
}
