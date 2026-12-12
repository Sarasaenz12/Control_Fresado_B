import { BusinessRuleViolation } from '../../../common/errors/domain-error.js';
import { isValidDay } from '../../../common/time/day-range.js';
import { daysBetween } from '../domain/consolidated.js';

/** Un rango largo recorre todos los registros: se acota a un año. */
export const MAX_REPORT_DAYS = 366;

/** Valida un rango de días del laboratorio (`AAAA-MM-DD`, ambos incluidos). Lanza `BusinessRuleViolation` (422). */
export function assertReportRange(from: string, to: string): void {
  if (!isValidDay(from) || !isValidDay(to)) {
    throw new BusinessRuleViolation(
      'Las fechas deben ser días válidos (AAAA-MM-DD).',
      'REPORT_DATE_INVALID',
    );
  }
  if (from > to) {
    throw new BusinessRuleViolation(
      'La fecha inicial no puede ser posterior a la final.',
      'REPORT_RANGE_INVALID',
    );
  }
  if (daysBetween(from, to).length > MAX_REPORT_DAYS) {
    throw new BusinessRuleViolation(
      `El rango no puede pasar de ${MAX_REPORT_DAYS} días.`,
      'REPORT_RANGE_TOO_LONG',
    );
  }
}
