import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { writeAudit } from '../../audit/index.js';
import {
  OrderRequestRepository,
  type NewOrderFile,
  type OrderFileRecord,
  type RequestRecord,
  type SaveRequestInput,
} from '../application/order-request-repository.js';
import {
  MAX_ORDER_FILES,
  samePatient,
  type ChosenMethod,
  type RequestDetails,
} from '../domain/order-request.js';
import type { SheetRequest } from '../domain/order-sheet.js';

const withDeclarer = {
  consentBy: { select: { name: true } },
  order: { select: { client: true } },
} satisfies Prisma.OrderRequestInclude;
const withUploader = {
  uploadedBy: { select: { name: true } },
} satisfies Prisma.OrderFileInclude;

const toRecord = (
  row: Prisma.OrderRequestGetPayload<{ include: typeof withDeclarer }>,
): RequestRecord => ({
  observations: row.observations,
  // Aquí solo se escriben las dos formas del formulario.
  paymentMethod: row.paymentMethod as ChosenMethod | null,
  patient:
    row.patientName || row.patientIdentification
      ? { name: row.patientName, identification: row.patientIdentification }
      : null,
  consent:
    // Sin un trabajador que la declare, la declaró el cliente al pedir.
    row.consentAt && {
      at: row.consentAt,
      by: row.consentBy?.name ?? row.order.client,
    },
});

const toFile = (
  row: Prisma.OrderFileGetPayload<{ include: typeof withUploader }>,
): OrderFileRecord => ({
  id: row.id,
  position: row.position,
  stored:
    row.fileKey && row.name && row.size !== null
      ? { key: row.fileKey, name: row.name, size: row.size }
      : null,
  url: row.url,
  uploadedBy: row.uploadedBy?.name ?? null,
  uploadedAt: row.uploadedAt,
});

export const requestColumns = (d: RequestDetails) => ({
  observations: d.observations,
  paymentMethod: d.paymentMethod,
  patientName: d.patient?.name ?? null,
  patientIdentification: d.patient?.identification ?? null,
});

@Injectable()
export class PrismaOrderRequestRepository extends OrderRequestRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async find(orderId: string) {
    const row = await this.prisma.orderRequest.findUnique({
      where: { orderId },
      include: withDeclarer,
    });
    return row && toRecord(row);
  }

  save({ orderId, details, consent }: SaveRequestInput) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const row = await tx.orderRequest.findUnique({
        where: { orderId },
        include: withDeclarer,
      });
      const before = row && toRecord(row);
      const data = {
        ...requestColumns(details),
        ...(consent && { consentAt: consent.at, consentById: consent.byId }),
        ...(details.patient === null && { consentAt: null, consentById: null }),
      };
      const saved = await tx.orderRequest.upsert({
        where: { orderId },
        create: { orderId, ...data },
        update: data,
        include: withDeclarer,
      });
      const changed = {
        observations: details.observations !== (before?.observations ?? null),
        paymentMethod:
          details.paymentMethod !== (before?.paymentMethod ?? null),
        patient: !samePatient(before?.patient ?? null, details.patient),
      };
      if (Object.values(changed).some(Boolean)) {
        // Qué cambió, sin copiar el texto: puede decir quién es el paciente, y la bitácora no se borra.
        await writeAudit(tx, {
          action: 'ORDER_REQUEST_UPDATED',
          entity: 'Order',
          entityId: orderId,
          before: changed.paymentMethod
            ? { paymentMethod: before?.paymentMethod ?? null }
            : null,
          after: {
            ...(changed.paymentMethod && {
              paymentMethod: details.paymentMethod,
            }),
            ...(changed.observations && {
              observations: details.observations ? 'WRITTEN' : 'CLEARED',
            }),
            ...(changed.patient && {
              patient: details.patient ? 'WRITTEN' : 'CLEARED',
            }),
          },
        });
      }
      return toRecord(saved);
    });
  }

  async fillFromSheet(orderId: string, { links, ...details }: SheetRequest) {
    await this.prisma.$transaction(async (tx) => {
      // Si ya hay algo no se crea nada, tampoco los archivos.
      const { count } = await tx.orderRequest.createMany({
        data: { orderId, ...requestColumns(details) },
        skipDuplicates: true,
      });
      if (count === 0 || links.length === 0) return;
      await this.lockOrder(tx, orderId);
      const first = await this.nextPosition(tx, orderId);
      await tx.orderFile.createMany({
        data: links.map((url, i) => ({ orderId, url, position: first + i })),
      });
    });
  }

  async listFiles(orderId: string) {
    const rows = await this.prisma.orderFile.findMany({
      where: { orderId, removedAt: null },
      include: withUploader,
      orderBy: { position: 'asc' },
    });
    return rows.map(toFile);
  }

  async patientNames(orderIds: string[]) {
    const rows = await this.prisma.orderRequest.findMany({
      where: { orderId: { in: orderIds }, patientName: { not: null } },
      select: { orderId: true, patientName: true },
    });
    return new Map(rows.map((r) => [r.orderId, r.patientName!]));
  }

  addFile({ orderId, key, name, size, uploadedById, at }: NewOrderFile) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const current = await tx.orderFile.count({
        where: { orderId, removedAt: null },
      });
      if (current >= MAX_ORDER_FILES) {
        throw new Conflict(
          `La orden ya tiene ${MAX_ORDER_FILES} archivos, que es el máximo.`,
          'ORDER_FILES_FULL',
        );
      }
      const position = await this.nextPosition(tx, orderId);
      const row = await tx.orderFile.create({
        data: {
          orderId,
          position,
          fileKey: key,
          name,
          size,
          uploadedById,
          uploadedAt: at,
        },
        include: withUploader,
      });
      await writeAudit(tx, {
        action: 'ORDER_FILE_ADDED',
        entity: 'Order',
        entityId: orderId,
        after: { file: position },
      });
      return toFile(row);
    });
  }

  async removeFile(
    orderId: string,
    file: OrderFileRecord,
    reason: string,
    at: Date,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.orderFile.updateMany({
        where: { id: file.id, removedAt: null },
        data: { removedAt: at, fileKey: null, name: null, url: null },
      });
      if (count === 0) {
        throw new Conflict('Ese archivo ya se quitó.', 'ORDER_FILE_REMOVED');
      }
      await writeAudit(tx, {
        action: 'ORDER_FILE_REMOVED',
        entity: 'Order',
        entityId: orderId,
        before: { file: file.position },
        reason,
      });
    });
  }

  /** Dos cambios a la vez en la misma orden van uno tras otro. */
  private lockOrder(tx: Prisma.TransactionClient, orderId: string) {
    return tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
  }

  /** Cuenta también los quitados: un número no se repite. */
  private async nextPosition(tx: Prisma.TransactionClient, orderId: string) {
    const { _max } = await tx.orderFile.aggregate({
      where: { orderId },
      _max: { position: true },
    });
    return (_max.position ?? 0) + 1;
  }
}
