import type { DocumentReading } from '../domain/document-reading.js';
import type { DocumentKind, ReviewReason } from '../domain/order-document.js';

export interface OrderDocumentRecord {
  id: string;
  kind: DocumentKind;
  /** Nulo mientras espera revisión. */
  orderId: string | null;
  fileKey: string;
  name: string;
  size: number;
  detectedNumber: string | null;
  reviewReason: ReviewReason | null;
  /** Lo leído del contenido, si se pudo. */
  reading: DocumentReading | null;
  uploadedAt: Date;
}

export interface NewOrderDocument {
  kind: DocumentKind;
  orderId: string | null;
  fileKey: string;
  name: string;
  size: number;
  detectedNumber: string | null;
  reviewReason: ReviewReason | null;
  reading: DocumentReading | null;
  uploadedById: string;
  uploadedAt: Date;
}

/** Puerto de persistencia de los PDF de las órdenes (Prisma en producción, memoria en las pruebas). */
export abstract class OrderDocumentRepository {
  /** Lanza `Conflict` (`DOCUMENT_ALREADY_LINKED`) si esa orden ya tiene un PDF de esa clase. */
  abstract create(doc: NewOrderDocument): Promise<OrderDocumentRecord>;
  abstract findById(id: string): Promise<OrderDocumentRecord | null>;
  /** Los que esperan revisión, los más viejos primero. */
  abstract listPending(): Promise<OrderDocumentRecord[]>;
  abstract listByOrder(orderId: string): Promise<OrderDocumentRecord[]>;
  /**
   * Asocia un pendiente a una orden y lo saca de la cola. Solo si sigue pendiente y la orden no tiene ya un PDF de
   * esa clase: lanza `Conflict` (`DOCUMENT_NOT_PENDING` / `DOCUMENT_ALREADY_LINKED`).
   */
  abstract link(id: string, orderId: string): Promise<OrderDocumentRecord>;
}
