import type { NewPaymentInput, PaymentMethod } from '../domain/payment.js';

export interface PaymentRecord {
  id: string;
  orderId: string;
  amount: number;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  createdBy: string;
  createdAt: Date;
  /** null = vigente. */
  voided: { at: Date; by: string; reason: string } | null;
  receipt: ReceiptMeta | null;
}

/** Descripción del comprobante; el archivo vive en el almacenamiento. */
export interface ReceiptMeta {
  key: string;
  name: string;
  mimeType: string;
}

export interface RecordPaymentInput extends NewPaymentInput {
  orderId: string;
  /** Lo abonado que el servicio leyó: solo se anota si sigue así. */
  paidBefore: number;
  createdById: string;
  at: Date;
}

export interface VoidPaymentInput {
  payment: PaymentRecord;
  reason: string;
  voidedById: string;
  at: Date;
}

/** Puerto de persistencia de abonos. Cada cambio deja su rastro en la misma transacción. */
export abstract class PaymentRepository {
  /** Los de una orden, también los anulados, del más antiguo al más reciente. */
  abstract listByOrder(orderId: string): Promise<PaymentRecord[]>;
  /** Lanza `Conflict` (`PAYMENTS_CHANGED`) si entró o se anuló otro abono mientras tanto: así no se cobra de más. */
  abstract record(input: RecordPaymentInput): Promise<PaymentRecord>;
  /** Lanza `Conflict` (`PAYMENT_ALREADY_VOIDED`) si ya estaba anulado. */
  abstract void(input: VoidPaymentInput): Promise<PaymentRecord>;
  abstract setReceipt(
    payment: PaymentRecord,
    receipt: ReceiptMeta,
  ): Promise<PaymentRecord>;
}
