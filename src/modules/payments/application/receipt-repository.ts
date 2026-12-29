import type { ReceiptMeta } from './payment-repository.js';

/** Comprobante que subió el cliente. Espera hasta que se anota su abono o se dice por qué no sirve. */
export interface ClientReceiptRecord {
  id: string;
  orderId: string;
  /** null = el archivo ya es del abono que se anotó con él. */
  key: string | null;
  name: string;
  mimeType: string;
  sentAt: Date;
  state: 'WAITING' | 'RECORDED' | 'REJECTED';
  rejection: { at: Date; by: string; reason: string } | null;
}

export interface NewClientReceipt {
  orderId: string;
  file: ReceiptMeta;
  at: Date;
}

export interface RejectReceiptInput {
  receipt: ClientReceiptRecord;
  reason: string;
  reviewedById: string;
  at: Date;
}

/** Puerto de los comprobantes del cliente. Anotar el abono de uno es de `PaymentRepository.record`. */
export abstract class ReceiptRepository {
  /** Los de una orden, del más antiguo al más reciente. */
  abstract listByOrder(orderId: string): Promise<ClientReceiptRecord[]>;
  /** Los que esperan revisión en varias órdenes, del más reciente al más antiguo. */
  abstract listWaiting(orderIds: string[]): Promise<ClientReceiptRecord[]>;
  /** `maxWaiting`: cuántos pueden esperar a la vez; si ya están, lanza `Conflict` (`TOO_MANY_RECEIPTS`). */
  abstract add(
    receipt: NewClientReceipt,
    maxWaiting: number,
  ): Promise<ClientReceiptRecord>;
  /** Lanza `Conflict` (`RECEIPT_ALREADY_REVIEWED`) si alguien lo revisó antes. */
  abstract reject(input: RejectReceiptInput): Promise<ClientReceiptRecord>;
  /** Órdenes con algún comprobante en espera. */
  abstract ordersToReview(): Promise<string[]>;
}
