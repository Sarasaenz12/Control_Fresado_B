import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { writeAudit } from '../../audit/index.js';
import { alreadyReviewed } from './prisma-receipt-repository.js';
import {
  PaymentRepository,
  type PaymentRecord,
  type ReceiptMeta,
  type RecordPaymentInput,
  type VoidPaymentInput,
} from '../application/payment-repository.js';

const withPeople = {
  createdBy: { select: { name: true } },
  voidedBy: { select: { name: true } },
} satisfies Prisma.PaymentInclude;

type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof withPeople }>;

const toRecord = (row: PaymentRow): PaymentRecord => ({
  id: row.id,
  orderId: row.orderId,
  amount: row.amount,
  paidOn: row.paidOn.toISOString().slice(0, 10),
  method: row.method,
  reference: row.reference,
  createdBy: row.createdBy.name,
  createdAt: row.createdAt,
  // Las columnas de la anulación se escriben juntas, y las del comprobante también.
  voided:
    row.voidedAt && row.voidedBy && row.voidReason
      ? { at: row.voidedAt, by: row.voidedBy.name, reason: row.voidReason }
      : null,
  receipt:
    row.receiptKey && row.receiptName && row.receiptMime
      ? {
          key: row.receiptKey,
          name: row.receiptName,
          mimeType: row.receiptMime,
        }
      : null,
});

@Injectable()
export class PrismaPaymentRepository extends PaymentRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listByOrder(orderId: string) {
    const rows = await this.prisma.payment.findMany({
      where: { orderId },
      include: withPeople,
      orderBy: [{ paidOn: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toRecord);
  }

  async listActive(orderIds: string[]) {
    const rows = await this.prisma.payment.findMany({
      where: { orderId: { in: orderIds }, voidedAt: null },
      include: withPeople,
      orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map(toRecord);
  }

  record(input: RecordPaymentInput) {
    const { orderId, amount, method, reference, createdById } = input;
    return this.prisma.$transaction(async (tx) => {
      // La orden queda tomada: dos abonos a la vez se anotan uno tras otro y el segundo ve el saldo nuevo.
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
      const { _sum } = await tx.payment.aggregate({
        where: { orderId, voidedAt: null },
        _sum: { amount: true },
      });
      if ((_sum.amount ?? 0) !== input.paidBefore) {
        throw new Conflict(
          'Los abonos de la orden cambiaron; revisa el saldo e intenta de nuevo.',
          'PAYMENTS_CHANGED',
        );
      }
      const receipt = input.clientReceiptId
        ? await this.takeReceipt(tx, input.clientReceiptId, input)
        : null;
      const row = await tx.payment.create({
        data: {
          orderId,
          amount,
          paidOn: new Date(input.paidOn),
          method,
          reference,
          createdById,
          createdAt: input.at,
          ...receipt,
        },
        include: withPeople,
      });
      await writeAudit(tx, {
        action: 'ORDER_PAYMENT_RECORDED',
        entity: 'Order',
        entityId: orderId,
        after: { payment: amount, method, paidOn: input.paidOn, reference },
      });
      return toRecord(row);
    });
  }

  /** El archivo que subió el cliente pasa a ser el del abono, y su comprobante deja de esperar. */
  private async takeReceipt(
    tx: Prisma.TransactionClient,
    id: string,
    { orderId, createdById, at }: RecordPaymentInput,
  ) {
    const waiting = await tx.clientReceipt.findFirst({
      where: { id, orderId, reviewedAt: null },
    });
    if (!waiting) throw alreadyReviewed();
    await tx.clientReceipt.update({
      where: { id },
      data: { fileKey: null, reviewedAt: at, reviewedById: createdById },
    });
    return {
      receiptKey: waiting.fileKey,
      receiptName: waiting.name,
      receiptMime: waiting.mimeType,
      clientReceipt: { connect: { id } },
    };
  }

  void({ payment, reason, voidedById, at }: VoidPaymentInput) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.payment.updateMany({
        where: { id: payment.id, voidedAt: null },
        data: { voidedAt: at, voidedById, voidReason: reason },
      });
      if (count === 0) {
        throw new Conflict(
          'Ese abono ya estaba anulado.',
          'PAYMENT_ALREADY_VOIDED',
        );
      }
      await writeAudit(tx, {
        action: 'ORDER_PAYMENT_VOIDED',
        entity: 'Order',
        entityId: payment.orderId,
        before: {
          payment: payment.amount,
          method: payment.method,
          paidOn: payment.paidOn,
        },
        reason,
      });
      return this.find(tx, payment.id);
    });
  }

  setReceipt(payment: PaymentRecord, receipt: ReceiptMeta) {
    return this.prisma.$transaction(async (tx) => {
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          receiptKey: receipt.key,
          receiptName: receipt.name,
          receiptMime: receipt.mimeType,
        },
      });
      await writeAudit(tx, {
        action: 'ORDER_PAYMENT_RECEIPT_SET',
        entity: 'Order',
        entityId: payment.orderId,
        before: payment.receipt && { receipt: payment.receipt.name },
        after: { payment: payment.amount, receipt: receipt.name },
      });
      return this.find(tx, payment.id);
    });
  }

  private async find(tx: Prisma.TransactionClient, id: string) {
    return toRecord(
      await tx.payment.findUniqueOrThrow({
        where: { id },
        include: withPeople,
      }),
    );
  }
}
