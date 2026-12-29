import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { writeAudit } from '../../audit/index.js';
import {
  ReceiptRepository,
  type ClientReceiptRecord,
  type NewClientReceipt,
  type RejectReceiptInput,
} from '../application/receipt-repository.js';

const withReviewer = {
  reviewedBy: { select: { name: true } },
} satisfies Prisma.ClientReceiptInclude;

type ReceiptRow = Prisma.ClientReceiptGetPayload<{
  include: typeof withReviewer;
}>;

const stateOf = (row: ReceiptRow): ClientReceiptRecord['state'] => {
  if (row.rejectReason !== null) return 'REJECTED';
  return row.paymentId === null ? 'WAITING' : 'RECORDED';
};

const toRecord = (row: ReceiptRow): ClientReceiptRecord => ({
  id: row.id,
  orderId: row.orderId,
  key: row.fileKey,
  name: row.name,
  mimeType: row.mimeType,
  sentAt: row.sentAt,
  state: stateOf(row),
  // Las columnas del rechazo se escriben juntas.
  rejection:
    row.rejectReason && row.reviewedAt && row.reviewedBy
      ? {
          at: row.reviewedAt,
          by: row.reviewedBy.name,
          reason: row.rejectReason,
        }
      : null,
});

export const alreadyReviewed = () =>
  new Conflict(
    'Ese comprobante ya lo revisó otra persona.',
    'RECEIPT_ALREADY_REVIEWED',
  );

@Injectable()
export class PrismaReceiptRepository extends ReceiptRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listByOrder(orderId: string) {
    const rows = await this.prisma.clientReceipt.findMany({
      where: { orderId },
      include: withReviewer,
      orderBy: { sentAt: 'asc' },
    });
    return rows.map(toRecord);
  }

  async listWaiting(orderIds: string[]) {
    const rows = await this.prisma.clientReceipt.findMany({
      where: { orderId: { in: orderIds }, reviewedAt: null },
      include: withReviewer,
      orderBy: { sentAt: 'desc' },
    });
    return rows.map(toRecord);
  }

  add({ orderId, file, at }: NewClientReceipt, maxWaiting: number) {
    return this.prisma.$transaction(async (tx) => {
      // La orden queda tomada: dos envíos a la vez se cuentan uno tras otro.
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
      const waiting = await tx.clientReceipt.count({
        where: { orderId, reviewedAt: null },
      });
      if (waiting >= maxWaiting) {
        throw new Conflict(
          `Ya hay ${waiting} comprobantes en revisión. Espera a que VANTIA los revise.`,
          'TOO_MANY_RECEIPTS',
        );
      }
      const row = await tx.clientReceipt.create({
        data: {
          orderId,
          fileKey: file.key,
          name: file.name,
          mimeType: file.mimeType,
          sentAt: at,
        },
        include: withReviewer,
      });
      // Sin el nombre del archivo: lo escribió el cliente y podría decir de qué paciente es.
      await writeAudit(tx, {
        action: 'ORDER_RECEIPT_SENT',
        entity: 'Order',
        entityId: orderId,
        after: { origin: 'CATALOG' },
      });
      return toRecord(row);
    });
  }

  reject({ receipt, reason, reviewedById, at }: RejectReceiptInput) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.clientReceipt.updateMany({
        where: { id: receipt.id, reviewedAt: null },
        data: { rejectReason: reason, reviewedAt: at, reviewedById },
      });
      if (count === 0) throw alreadyReviewed();
      await writeAudit(tx, {
        action: 'ORDER_RECEIPT_REJECTED',
        entity: 'Order',
        entityId: receipt.orderId,
        reason,
      });
      return toRecord(
        await tx.clientReceipt.findUniqueOrThrow({
          where: { id: receipt.id },
          include: withReviewer,
        }),
      );
    });
  }

  async ordersToReview() {
    const rows = await this.prisma.clientReceipt.findMany({
      where: { reviewedAt: null },
      select: { orderId: true },
      distinct: ['orderId'],
    });
    return rows.map((r) => r.orderId);
  }
}
