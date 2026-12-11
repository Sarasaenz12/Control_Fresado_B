import type { AttachmentMeta } from '../domain/attachment.js';
import type { IntakeItem } from '../domain/intake.js';

export interface IntakeRecord {
  id: string;
  supplierId: string;
  /** Ya normalizado (ver `normalizeInvoiceNumber`). */
  invoiceNumber: string;
  /** Día de la compra, `AAAA-MM-DD` (sin hora: evita problemas de zona horaria). */
  date: string;
  items: IntakeItem[];
  /** Documento de la factura, opcional. */
  attachment: AttachmentMeta | null;
}

export type NewIntake = Omit<IntakeRecord, 'id' | 'attachment'>;

/** Puerto de persistencia de ingresos (Prisma en producción, memoria en las pruebas). */
export abstract class IntakeRepository {
  abstract list(): Promise<IntakeRecord[]>;
  abstract findById(id: string): Promise<IntakeRecord | null>;
  /** El ingreso de ese proveedor con esa factura (ya normalizada), si existe. */
  abstract findByInvoice(
    supplierId: string,
    invoiceNumber: string,
  ): Promise<IntakeRecord | null>;
  /**
   * Atómico: guarda el ingreso, sus líneas y **un disco disponible por cada unidad**, cada uno ligado a este ingreso.
   * Lanza `Conflict` (`INVOICE_EXISTS`) si ese proveedor ya tiene esa factura, incluso con dos peticiones simultáneas.
   */
  /** Guarda (o quita, con null) la descripción del adjunto. */
  abstract setAttachment(
    id: string,
    attachment: AttachmentMeta | null,
  ): Promise<IntakeRecord>;
  abstract create(data: NewIntake): Promise<IntakeRecord>;
}
