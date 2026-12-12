import { localDay } from '../../../common/time/day-range.js';
import {
  consolidatedSheets,
  inUseSheets,
  movementsSheets,
  purchasesSheets,
  stockSheets,
  usageTimesSheets,
  type ExportSheet,
} from '../domain/export-sheets.js';
import { ConsolidatedService } from './consolidated.service.js';
import {
  InventoryReportsService,
  type DatedFilter,
  type MaterialFilter,
} from './inventory-reports.service.js';
import { ExcelExporter } from './ports.js';

export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface ExportedFile {
  fileName: string;
  bytes: Buffer;
}

/**
 * Exporta a `.xlsx` los mismos reportes de la pantalla: pide los datos a los mismos servicios (así no pueden
 * diferir) y solo les cambia el formato. Nada de órdenes, clientes ni pacientes: los reportes no los traen.
 */
export class ReportExportService {
  constructor(
    private readonly consolidated: ConsolidatedService,
    private readonly inventory: InventoryReportsService,
    private readonly exporter: ExcelExporter,
    private readonly timeZone: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async consolidatedReport(from: string, to: string) {
    const report = await this.consolidated.get(from, to);
    return this.file(`consolidado_${from}_${to}`, consolidatedSheets(report));
  }

  async stock(filter: MaterialFilter) {
    return this.file(
      `existencias_${this.today()}`,
      stockSheets(await this.inventory.stock(filter)),
    );
  }

  async inUse(filter: MaterialFilter) {
    return this.file(
      `discos-en-uso_${this.today()}`,
      inUseSheets(await this.inventory.inUse(filter)),
    );
  }

  async movements(filter: DatedFilter) {
    return this.file(
      `movimientos_${filter.from}_${filter.to}`,
      movementsSheets(await this.inventory.movements(filter)),
    );
  }

  async usageTimes(filter: DatedFilter) {
    return this.file(
      `tiempos-de-uso_${filter.from}_${filter.to}`,
      usageTimesSheets(await this.inventory.usageTimes(filter)),
    );
  }

  async purchases(filter: DatedFilter) {
    return this.file(
      `compras_${filter.from}_${filter.to}`,
      purchasesSheets(await this.inventory.purchases(filter)),
    );
  }

  private today() {
    return localDay(this.now(), this.timeZone);
  }

  private async file(
    name: string,
    sheets: ExportSheet[],
  ): Promise<ExportedFile> {
    return {
      fileName: `${name}.xlsx`,
      bytes: await this.exporter.build(sheets),
    };
  }
}
