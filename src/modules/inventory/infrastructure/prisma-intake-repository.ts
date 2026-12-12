import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import type { AttachmentMeta, AttachmentType } from '../domain/attachment.js';
import { writeAudit } from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  IntakeRepository,
  type IntakeRecord,
  type NewIntake,
} from '../application/intake-repository.js';

const withLines = {
  lines: { select: { referenceId: true, quantity: true } },
} as const;
type IntakeRow = Prisma.IntakeGetPayload<{ include: typeof withLines }>;

const toRecord = (row: IntakeRow): IntakeRecord => ({
  id: row.id,
  supplierId: row.supplierId,
  invoiceNumber: row.invoiceNumber,
  date: row.date.toISOString().slice(0, 10),
  items: row.lines,
  attachment: row.attachmentKey
    ? {
        key: row.attachmentKey,
        name: row.attachmentName ?? 'factura',
        mimeType: row.attachmentMime as AttachmentType,
        size: row.attachmentSize ?? 0,
      }
    : null,
});

@Injectable()
export class PrismaIntakeRepository extends IntakeRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list() {
    return (await this.prisma.intake.findMany({ include: withLines })).map(
      toRecord,
    );
  }

  async findById(id: string) {
    const row = await this.prisma.intake.findUnique({
      where: { id },
      include: withLines,
    });
    return row ? toRecord(row) : null;
  }

  async findByInvoice(supplierId: string, invoiceNumber: string) {
    const row = await this.prisma.intake.findUnique({
      where: { supplierId_invoiceNumber: { supplierId, invoiceNumber } },
      include: withLines,
    });
    return row ? toRecord(row) : null;
  }

  async setAttachment(id: string, attachment: AttachmentMeta | null) {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.intake.findUniqueOrThrow({
        where: { id },
        select: { attachmentName: true, attachmentSize: true },
      });
      const updated = await tx.intake.update({
        where: { id },
        data: {
          attachmentKey: attachment?.key ?? null,
          attachmentName: attachment?.name ?? null,
          attachmentMime: attachment?.mimeType ?? null,
          attachmentSize: attachment?.size ?? null,
        },
        include: withLines,
      });
      await writeAudit(tx, {
        action: 'INTAKE_ATTACHMENT_SET',
        entity: 'Intake',
        entityId: id,
        before: { name: current.attachmentName, size: current.attachmentSize },
        after: {
          name: attachment?.name ?? null,
          size: attachment?.size ?? null,
        },
      });
      return updated;
    });
    return toRecord(row);
  }

  /**
   * Una sola transacción: ingreso + líneas + un disco por unidad. Si algo falla no queda nada a medias.
   * La unicidad (proveedor, factura) la garantiza la base de datos, así dos peticiones simultáneas no pasan las dos.
   */
  async create(data: NewIntake) {
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const intake = await tx.intake.create({
          data: {
            supplierId: data.supplierId,
            invoiceNumber: data.invoiceNumber,
            date: new Date(data.date),
            lines: { create: data.items },
          },
          include: withLines,
        });
        await tx.disc.createMany({
          data: data.items.flatMap(({ referenceId, quantity }) =>
            Array.from({ length: quantity }, () => ({
              referenceId,
              intakeId: intake.id,
            })),
          ),
        });
        await writeAudit(tx, {
          action: 'INTAKE_CREATED',
          entity: 'Intake',
          entityId: intake.id,
          after: {
            supplierId: data.supplierId,
            invoiceNumber: data.invoiceNumber,
            date: data.date,
            discs: data.items.reduce((total, i) => total + i.quantity, 0),
          },
        });
        return intake;
      });
      return toRecord(row);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new Conflict(
          'Esa factura ya está registrada para ese proveedor.',
          'INVOICE_EXISTS',
        );
      }
      throw error;
    }
  }
}
