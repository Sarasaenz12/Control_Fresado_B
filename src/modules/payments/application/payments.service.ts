import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { FileStorage } from '../../../common/storage/file-storage.js';
import { localDay } from '../../../common/time/day-range.js';
import {
  balanceOf,
  editableOrder,
  normalizeStatusNote,
  type ListOrdersQueryDto,
  type OrderListing,
  type OrdersLookup,
} from '../../orders/index.js';
import {
  COLLECTIONS,
  collectionsOf,
  type Collection,
} from '../domain/collection.js';
import { findPaymentProblem, type PaymentMethod } from '../domain/payment.js';
import type { PaymentRecord, PaymentRepository } from './payment-repository.js';
import { saveReceiptFile } from './receipt-file.js';
import type { ReceiptRepository } from './receipt-repository.js';

export interface PaymentView {
  id: string;
  amount: number;
  /** Día en que pagó (`AAAA-MM-DD`). */
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  /** Nombre de quien lo anotó y cuándo (ISO 8601). */
  createdBy: string;
  createdAt: string;
  /** null = vigente; el anulado no suma. */
  voided: { at: string; by: string; reason: string } | null;
  receipt: { name: string; mimeType: string } | null;
}

const toView = (p: PaymentRecord): PaymentView => ({
  id: p.id,
  amount: p.amount,
  paidOn: p.paidOn,
  method: p.method,
  reference: p.reference,
  createdBy: p.createdBy,
  createdAt: p.createdAt.toISOString(),
  voided: p.voided && { ...p.voided, at: p.voided.at.toISOString() },
  receipt: p.receipt && {
    name: p.receipt.name,
    mimeType: p.receipt.mimeType,
  },
});

/** Leidy y Camila anotan los abonos de una orden. El pago nunca frena la producción. */
export class PaymentsService {
  constructor(
    private readonly payments: PaymentRepository,
    private readonly receipts: Pick<ReceiptRepository, 'ordersToReview'>,
    private readonly orders: OrdersLookup,
    private readonly listing: OrderListing,
    private readonly storage: FileStorage,
    /** Tamaño máximo del comprobante, en bytes. */
    private readonly maxBytes: number,
    private readonly timeZone: string = 'America/Bogota',
    private readonly now: () => Date = () => new Date(),
  ) {}

  async list(orderId: string): Promise<PaymentView[]> {
    await this.requireOrder(orderId);
    return (await this.payments.listByOrder(orderId)).map(toView);
  }

  /** Los vigentes de varias órdenes, del más reciente al más antiguo, cada uno con su orden. */
  async listActive(
    orderIds: string[],
  ): Promise<(PaymentView & { orderId: string })[]> {
    return (await this.payments.listActive(orderIds)).map((p) => ({
      ...toView(p),
      orderId: p.orderId,
    }));
  }

  async record(
    orderId: string,
    input: {
      amount: number;
      paidOn: string;
      method: PaymentMethod;
      reference?: string;
      clientReceiptId?: string;
    },
    createdById: string,
  ): Promise<PaymentView> {
    const order = await editableOrder(this.orders, orderId);
    const now = this.now();
    const { paid, due, totalIsFinal } = balanceOf(order);
    const payment = {
      amount: input.amount,
      paidOn: input.paidOn,
      method: input.method,
      reference: input.reference?.trim().replace(/\s+/g, ' ') || null,
    };
    const problem = findPaymentProblem(payment, {
      due: totalIsFinal ? due : null,
      today: localDay(now, this.timeZone),
    });
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
    return toView(
      await this.payments.record({
        ...payment,
        orderId,
        paidBefore: paid,
        clientReceiptId: input.clientReceiptId ?? null,
        createdById,
        at: now,
      }),
    );
  }

  /** También en una orden cancelada: así se cierra la plata que se le devolvió al cliente. */
  async void(
    orderId: string,
    paymentId: string,
    rawReason: string,
    voidedById: string,
  ): Promise<PaymentView> {
    const payment = await this.requirePayment(orderId, paymentId);
    const reason = normalizeStatusNote(rawReason);
    if (reason === null) {
      throw new BusinessRuleViolation(
        'Escribe el motivo, de 3 a 200 caracteres.',
        'PAYMENT_REASON_INVALID',
      );
    }
    return toView(
      await this.payments.void({
        payment,
        reason,
        voidedById,
        at: this.now(),
      }),
    );
  }

  /** Sube o reemplaza el comprobante. */
  async attachReceipt(
    orderId: string,
    paymentId: string,
    file: { name: string; bytes: Buffer },
  ): Promise<PaymentView> {
    const payment = await this.requirePayment(orderId, paymentId);
    const saved = await saveReceiptFile(
      this.storage,
      this.maxBytes,
      file,
      (receipt) => this.payments.setReceipt(payment, receipt),
    );
    if (payment.receipt) await this.storage.remove(payment.receipt.key);
    return toView(saved);
  }

  async downloadReceipt(orderId: string, paymentId: string) {
    const { receipt } = await this.requirePayment(orderId, paymentId);
    const bytes = receipt && (await this.storage.read(receipt.key));
    if (!receipt || !bytes) {
      throw new NotFound('El abono no tiene comprobante.', 'RECEIPT_NOT_FOUND');
    }
    return { name: receipt.name, mimeType: receipt.mimeType, bytes };
  }

  /** Órdenes de un grupo, con los filtros y la paginación de la lista de órdenes. */
  async collection(group: Collection, query: ListOrdersQueryDto) {
    return this.listing.list({ ...query, ids: (await this.groups())[group] });
  }

  async counts(): Promise<Record<Collection, number>> {
    const groups = await this.groups();
    return Object.fromEntries(
      COLLECTIONS.map((c) => [c, groups[c].length]),
    ) as Record<Collection, number>;
  }

  /** El saldo se calcula (no se guarda), así que se recorren todas, como en el tablero. */
  private async groups(): Promise<Record<Collection, string[]>> {
    const groups: Record<Collection, string[]> = {
      OWED: [],
      PENDING: [],
      PARTIAL: [],
      PAID: [],
      REFUND: [],
      TO_REVIEW: await this.receipts.ordersToReview(),
    };
    for (const order of await this.orders.listAll()) {
      const cancelled = order.cancellation !== null;
      for (const c of collectionsOf(balanceOf(order), cancelled)) {
        groups[c].push(order.id);
      }
    }
    return groups;
  }

  private async requireOrder(orderId: string) {
    if (!(await this.orders.findById(orderId))) {
      throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    }
  }

  private async requirePayment(orderId: string, paymentId: string) {
    const payment = (await this.payments.listByOrder(orderId)).find(
      (p) => p.id === paymentId,
    );
    if (!payment) {
      throw new NotFound(
        'El abono no existe en esa orden.',
        'PAYMENT_NOT_FOUND',
      );
    }
    return payment;
  }
}
