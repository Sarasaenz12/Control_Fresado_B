import type { LabImage, LabProfile } from '../domain/lab-profile.js';

export interface InvoiceRecord {
  id: string;
  orderId: string;
  version: number;
  total: number;
  /** Salió con trabajos sin precio. */
  mayChange: boolean;
  issuedBy: string;
  issuedAt: Date;
  /** Clave del PDF en el almacenamiento. */
  fileKey: string;
}

export interface NewInvoice {
  orderId: string;
  version: number;
  total: number;
  mayChange: boolean;
  issuedById: string;
  issuedAt: Date;
  fileKey: string;
}

/** Puerto de persistencia de facturas y de los datos de VANTIA. Cada cambio deja su rastro en la misma transacción. */
export abstract class BillingRepository {
  /** Las de una orden, de la primera a la última. */
  abstract listInvoices(orderId: string): Promise<InvoiceRecord[]>;
  /** Lanza `Conflict` (`INVOICE_VERSION_TAKEN`) si esa versión ya existe: otra persona la sacó al tiempo. */
  abstract addInvoice(invoice: NewInvoice): Promise<InvoiceRecord>;
  abstract getProfile(): Promise<LabProfile>;
  abstract saveProfile(profile: LabProfile): Promise<LabProfile>;
  /** Claves de las imágenes; null = no hay. */
  abstract getImageKeys(): Promise<Record<LabImage, string | null>>;
  abstract setImageKey(image: LabImage, key: string): Promise<void>;
}
