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
import { assertReportRange } from './report-range.js';
import { MillingSource } from './ports.js';

export class ConsolidatedService {
  constructor(
    private readonly source: MillingSource,
    private readonly timeZone: string,
  ) {}

  /** Consolidado de `from` a `to` (días `AAAA-MM-DD` del laboratorio, ambos incluidos). */
  async get(from: string, to: string): Promise<Consolidated> {
    assertReportRange(from, to);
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
