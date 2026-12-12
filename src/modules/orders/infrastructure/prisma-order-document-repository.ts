import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import type { DocumentReading } from '../domain/document-reading.js';
import { writeAudit } from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  OrderDocumentRepository,
  type NewOrderDocument,
  type OrderDocumentRecord,
} from '../application/order-document-repository.js';

type Row = Omit<OrderDocumentRecord, 'reading'> & {
  reading: Prisma.JsonValue | null;
};

const toRecord = (row: Row): OrderDocumentRecord => ({
  id: row.id,
  kind: row.kind,
  orderId: row.orderId,
  fileKey: row.fileKey,
  name: row.name,
  size: row.size,
  detectedNumber: row.detectedNumber,
  reviewReason: row.reviewReason,
  // Lo escribe solo el servicio con la forma de `DocumentReading`; en la base es JSON.
  reading: row.reading as unknown as DocumentReading | null,
  uploadedAt: row.uploadedAt,
});

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

@Injectable()
export class PrismaOrderDocumentRepository extends OrderDocumentRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create(doc: NewOrderDocument) {
    try {
      return toRecord(
        await this.prisma.$transaction(async (tx) => {
          const created = await tx.orderDocument.create({
            data: {
              ...doc,
              reading: (doc.reading ?? undefined) as unknown as
                Prisma.InputJsonValue | undefined,
            },
          });
          await writeAudit(tx, {
            action: 'ORDER_DOCUMENT_ATTACHED',
            entity: 'OrderDocument',
            entityId: created.id,
            after: {
              kind: created.kind,
              orderId: created.orderId,
              reviewReason: created.reviewReason,
            },
          });
          return created;
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new Conflict(
          'Esa orden ya tiene un PDF de esa clase.',
          'DOCUMENT_ALREADY_LINKED',
        );
      }
      throw error;
    }
  }

  async findById(id: string) {
    const row = await this.prisma.orderDocument.findUnique({ where: { id } });
    return row ? toRecord(row) : null;
  }

  async listPending() {
    const rows = await this.prisma.orderDocument.findMany({
      where: { orderId: null },
      orderBy: { uploadedAt: 'asc' },
    });
    return rows.map(toRecord);
  }

  async listByOrder(orderId: string) {
    const rows = await this.prisma.orderDocument.findMany({
      where: { orderId },
      orderBy: { uploadedAt: 'asc' },
    });
    return rows.map(toRecord);
  }

  async link(id: string, orderId: string) {
    try {
      return toRecord(
        await this.prisma.$transaction(async (tx) => {
          // `orderId: null` en el filtro: si otra petición ya lo asoció, no se pisa (count = 0).
          const { count } = await tx.orderDocument.updateMany({
            where: { id, orderId: null },
            data: { orderId, reviewReason: null },
          });
          if (count === 0) {
            throw new Conflict(
              'El documento ya no está pendiente.',
              'DOCUMENT_NOT_PENDING',
            );
          }
          await writeAudit(tx, {
            action: 'ORDER_DOCUMENT_LINKED',
            entity: 'OrderDocument',
            entityId: id,
            before: { orderId: null },
            after: { orderId },
          });
          return tx.orderDocument.findUniqueOrThrow({ where: { id } });
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new Conflict(
          'Esa orden ya tiene un PDF de esa clase.',
          'DOCUMENT_ALREADY_LINKED',
        );
      }
      throw error;
    }
  }
}
