import type { ReportArea } from '../domain/consolidated.js';
import type { ExportSheet } from '../domain/export-sheets.js';
import type {
  PurchaseInput,
  ReferenceInfo,
} from '../domain/inventory-reports.js';

/** Una verificación vigente con todo lo que el consolidado necesita ya resuelto. */
export interface MilledPieces {
  at: Date;
  material: string;
  /** Tipo de trabajo del procedimiento. */
  procedure: string;
  /** Área **actual** de la orden: si Camila la corrigió, el reporte cuenta con la corrección. */
  area: ReportArea;
  pieces: number;
}

/** De dónde salen las piezas fresadas válidas (verificaciones vigentes, sin reprocesos). */
export abstract class MillingSource {
  /** Con `from <= at < to`. */
  abstract listValid(from: Date, to: Date): Promise<MilledPieces[]>;
}

/** Existencias de una referencia. */
export interface StockLine {
  referenceId: string;
  name: string;
  material: string;
  brand: string;
  discType: string;
  available: number;
  inUse: number;
  retired: number;
  minStock: number | null;
  lowStock: boolean;
}

/** Un periodo de uso de un disco, con el instante de la entrega y el nombre de quien lo recibió. */
export interface UseRecord {
  discNumber: string | null;
  referenceId: string;
  recipient: string;
  deliveredAt: Date;
  /** `AAAA-MM-DD`; nulo mientras el disco sigue en uso. */
  endedOn: string | null;
  outcome: 'EXHAUSTED' | 'REUSABLE' | null;
}

/** De dónde salen los datos de inventario y discos de los reportes. */
export abstract class InventoryReportSource {
  abstract stock(filter: {
    materialId?: string;
    referenceId?: string;
  }): Promise<StockLine[]>;
  abstract references(): Promise<ReferenceInfo[]>;
  /** Compras con `from <= date <= to`. */
  abstract purchases(from: string, to: string): Promise<PurchaseInput[]>;
  abstract uses(): Promise<UseRecord[]>;
}

/** Arma un `.xlsx` con las hojas dadas. */
export abstract class ExcelExporter {
  abstract build(sheets: ExportSheet[]): Promise<Buffer>;
}
