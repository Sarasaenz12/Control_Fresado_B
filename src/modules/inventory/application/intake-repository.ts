import type { IntakeItem } from '../domain/intake.js';

export interface IntakeRecord {
  id: string;
  supplierId: string;
  /** Ya normalizado (ver `normalizeInvoiceNumber`). */
  invoiceNumber: string;
  /** Día de la compra, `AAAA-MM-DD` (sin hora: evita problemas de zona horaria). */
  date: string;
  items: IntakeItem[];
}

export type NewIntake = Omit<IntakeRecord, 'id'>;

/** Puerto de persistencia de ingresos (Prisma en producción, memoria en las pruebas). */
export abstract class IntakeRepository {
  abstract list(): Promise<IntakeRecord[]>;
  abstract findById(id: string): Promise<IntakeRecord | null>;
  /**
   * Atómico: guarda el ingreso, sus líneas y **un disco disponible por cada unidad**, cada uno ligado a este ingreso.
   * Lanza `Conflict` (`INVOICE_EXISTS`) si ese proveedor ya tiene esa factura, incluso con dos peticiones simultáneas.
   */
  abstract create(data: NewIntake): Promise<IntakeRecord>;
}
