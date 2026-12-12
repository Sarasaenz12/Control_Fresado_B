import type { StockRow } from './stock.service.js';

/** Una referencia con sus nombres ya resueltos. */
export interface ReferenceInfo {
  id: string;
  /** Medida corta: `98×18 A2`. */
  name: string;
  materialId: string;
  material: string;
}

/** Una compra: proveedor, factura, día y lo comprado por referencia. */
export interface IntakeSummary {
  /** Día de la factura, `AAAA-MM-DD`. */
  date: string;
  supplier: string;
  invoiceNumber: string;
  items: { referenceId: string; quantity: number }[];
}

/** API pública de lectura del inventario para otros módulos (reportes). Quien la usa no toca las tablas. */
export abstract class InventoryLookup {
  /** Existencias por referencia, con los filtros opcionales. */
  abstract stock(filter: {
    materialId?: string;
    referenceId?: string;
  }): Promise<StockRow[]>;
  abstract listReferences(): Promise<ReferenceInfo[]>;
  /** Compras con `from <= date <= to` (días `AAAA-MM-DD`). */
  abstract listIntakes(from: string, to: string): Promise<IntakeSummary[]>;
}
