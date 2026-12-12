import { localDay } from '../../../common/time/day-range.js';
import {
  inUseReport,
  movementsReport,
  purchasesReport,
  usageTimesReport,
  type ReferenceInfo,
  type ReportFilter,
  type UseInput,
} from '../domain/inventory-reports.js';
import { InventoryReportSource, type StockLine } from './ports.js';
import { assertReportRange } from './report-range.js';

export interface MaterialFilter {
  materialId?: string;
  referenceId?: string;
}

export interface DatedFilter extends MaterialFilter {
  /** Días del laboratorio (`AAAA-MM-DD`), ambos incluidos. */
  from: string;
  to: string;
}

/**
 * Reportes de inventario y de discos (solo lectura): existencias, discos en uso, movimientos, tiempos de uso y
 * compras por proveedor. Todos aceptan filtro por material y por referencia; los que miran un periodo, por días.
 */
export class InventoryReportsService {
  constructor(
    private readonly source: InventoryReportSource,
    private readonly timeZone: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Existencias ahora, por referencia (disponibles, en uso y retirados), con el aviso de stock bajo. */
  async stock(filter: MaterialFilter) {
    const items = await this.source.stock(filter);
    return { totals: totalsOf(items), items };
  }

  /** Discos que están ahora en producción y desde cuándo. */
  async inUse(filter: MaterialFilter) {
    const { refs, uses } = await this.load();
    return inUseReport(uses, refs, localDay(this.now(), this.timeZone), filter);
  }

  /** Ingresos, entregas y devoluciones del periodo, en orden cronológico. */
  async movements(filter: DatedFilter) {
    assertReportRange(filter.from, filter.to);
    const [{ refs, uses }, purchases] = await Promise.all([
      this.load(),
      this.source.purchases(filter.from, filter.to),
    ]);
    return movementsReport(purchases, uses, refs, filter);
  }

  /** Cuánto duró cada uso terminado en el periodo, con promedios. */
  async usageTimes(filter: DatedFilter) {
    assertReportRange(filter.from, filter.to);
    const { refs, uses } = await this.load();
    return usageTimesReport(uses, refs, filter);
  }

  /** Lo comprado a cada proveedor en el periodo. */
  async purchases(filter: DatedFilter) {
    assertReportRange(filter.from, filter.to);
    const [refs, purchases] = await Promise.all([
      this.references(),
      this.source.purchases(filter.from, filter.to),
    ]);
    return purchasesReport(purchases, refs, filter satisfies ReportFilter);
  }

  private async references() {
    return new Map<string, ReferenceInfo>(
      (await this.source.references()).map((r) => [r.id, r]),
    );
  }

  private async load() {
    const [refs, records] = await Promise.all([
      this.references(),
      this.source.uses(),
    ]);
    const uses = records.map((u): UseInput => ({
      discNumber: u.discNumber,
      referenceId: u.referenceId,
      recipient: u.recipient,
      startedOn: localDay(u.deliveredAt, this.timeZone),
      endedOn: u.endedOn,
      outcome: u.outcome,
    }));
    return { refs, uses };
  }
}

function totalsOf(items: StockLine[]) {
  return items.reduce(
    (t, i) => ({
      available: t.available + i.available,
      inUse: t.inUse + i.inUse,
      retired: t.retired + i.retired,
    }),
    { available: 0, inUse: 0, retired: 0 },
  );
}
