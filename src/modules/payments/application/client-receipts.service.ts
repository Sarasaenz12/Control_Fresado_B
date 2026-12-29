import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { FileStorage } from '../../../common/storage/file-storage.js';
import {
  balanceOf,
  normalizeStatusNote,
  type OrdersLookup,
} from '../../orders/index.js';
import { saveReceiptFile } from './receipt-file.js';
import type {
  ClientReceiptRecord,
  ReceiptRepository,
} from './receipt-repository.js';

/** Suficientes para quien paga en varias partes, sin que alguien llene el disco. */
export const MAX_WAITING_RECEIPTS = 5;

export interface ClientReceiptView {
  id: string;
  name: string;
  mimeType: string;
  /** ISO 8601. */
  sentAt: string;
  state: ClientReceiptRecord['state'];
  /** null = no se ha rechazado. */
  rejection: { at: string; by: string; reason: string } | null;
}

const toView = (r: ClientReceiptRecord): ClientReceiptView => ({
  id: r.id,
  name: r.name,
  mimeType: r.mimeType,
  sentAt: r.sentAt.toISOString(),
  state: r.state,
  rejection: r.rejection && {
    ...r.rejection,
    at: r.rejection.at.toISOString(),
  },
});

/** Comprobantes que sube el cliente. No son abonos: Leidy o Camila los revisan y anotan el abono (`PaymentsService`). */
export class ClientReceiptsService {
  constructor(
    private readonly receipts: ReceiptRepository,
    private readonly orders: Pick<OrdersLookup, 'findById'>,
    private readonly storage: FileStorage,
    /** Tamaño máximo, en bytes. */
    private readonly maxBytes: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Quien llama ya comprobó que la orden es de ese cliente. */
  async send(
    orderId: string,
    file: { name: string; bytes: Buffer },
  ): Promise<ClientReceiptView> {
    const order = await this.requireOrder(orderId);
    if (order.cancellation) {
      throw new BusinessRuleViolation(
        'La orden está cancelada: no recibe pagos.',
        'ORDER_CANCELLED',
      );
    }
    if (balanceOf(order).status === 'PAID') {
      throw new BusinessRuleViolation(
        'La orden ya está pagada.',
        'ORDER_ALREADY_PAID',
      );
    }
    return toView(
      await saveReceiptFile(this.storage, this.maxBytes, file, (saved) =>
        this.receipts.add(
          { orderId, file: saved, at: this.now() },
          MAX_WAITING_RECEIPTS,
        ),
      ),
    );
  }

  async list(orderId: string): Promise<ClientReceiptView[]> {
    await this.requireOrder(orderId);
    return (await this.receipts.listByOrder(orderId)).map(toView);
  }

  /** Los que esperan revisión en varias órdenes, cada uno con su orden. */
  async listWaiting(
    orderIds: string[],
  ): Promise<(ClientReceiptView & { orderId: string })[]> {
    return (await this.receipts.listWaiting(orderIds)).map((r) => ({
      ...toView(r),
      orderId: r.orderId,
    }));
  }

  /** No sirve: el motivo lo lee el cliente. */
  async reject(
    orderId: string,
    receiptId: string,
    rawReason: string,
    reviewedById: string,
  ): Promise<ClientReceiptView> {
    const receipt = await this.requireReceipt(orderId, receiptId);
    const reason = normalizeStatusNote(rawReason);
    if (reason === null) {
      throw new BusinessRuleViolation(
        'Escribe el motivo, de 3 a 200 caracteres.',
        'RECEIPT_REASON_INVALID',
      );
    }
    return toView(
      await this.receipts.reject({
        receipt,
        reason,
        reviewedById,
        at: this.now(),
      }),
    );
  }

  async download(orderId: string, receiptId: string) {
    const { key, name, mimeType } = await this.requireReceipt(
      orderId,
      receiptId,
    );
    const bytes = key && (await this.storage.read(key));
    if (!bytes) {
      throw new NotFound(
        'Ese comprobante ya está en su abono.',
        'RECEIPT_NOT_FOUND',
      );
    }
    return { name, mimeType, bytes };
  }

  private async requireOrder(orderId: string) {
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    return order;
  }

  private async requireReceipt(orderId: string, receiptId: string) {
    const receipt = (await this.receipts.listByOrder(orderId)).find(
      (r) => r.id === receiptId,
    );
    if (!receipt) {
      throw new NotFound(
        'El comprobante no existe en esa orden.',
        'RECEIPT_NOT_FOUND',
      );
    }
    return receipt;
  }
}
