import { BusinessRuleViolation } from '../../../common/errors/domain-error.js';
import {
  dayRange,
  isValidDay,
  localDay,
} from '../../../common/time/day-range.js';
import {
  buildConsolidated,
  daysBetween,
  type Consolidated,
} from '../domain/consolidated.js';
import { MillingSource } from './ports.js';

/** Un rango largo recorre todas las verificaciones: se acota a un año. */
export const MAX_REPORT_DAYS = 366;

export class ConsolidatedService {
  constructor(
    private readonly source: MillingSource,
    private readonly timeZone: string,
  ) {}

  /** Consolidado de `from` a `to` (días `AAAA-MM-DD` del laboratorio, ambos incluidos). */
  async get(from: string, to: string): Promise<Consolidated> {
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
    const pieces = await this.source.listValid(
      dayRange(from, this.timeZone).from,
      dayRange(to, this.timeZone).to,
    );
    return buildConsolidated(
      pieces.map((p) => ({
        day: localDay(p.at, this.timeZone),
        material: p.material,
        procedure: p.procedure,
        area: p.area,
        pieces: p.pieces,
      })),
      from,
      to,
    );
  }
}
