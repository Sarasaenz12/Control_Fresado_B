import { Injectable } from '@nestjs/common';
import { writeAudit } from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  ReprocessRepository,
  type NewReprocess,
  type ReprocessRecord,
} from '../application/reprocess-repository.js';
import type { RevertInput } from '../application/verification-repository.js';
import { Conflict } from '../../../common/errors/domain-error.js';

@Injectable()
export class PrismaReprocessRepository extends ReprocessRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  createMany(inputs: NewReprocess[]) {
    return this.prisma.$transaction(async (tx) => {
      const rows: ReprocessRecord[] = [];
      for (const data of inputs) {
        const created = await tx.reprocess.create({ data });
        await writeAudit(tx, {
          action: 'REPROCESS_CREATED',
          entity: 'Reprocess',
          entityId: created.id,
          after: {
            orderId: created.orderId,
            procedureId: created.procedureId,
            originalVerificationId: created.originalVerificationId,
            discId: created.discId,
            pieces: created.pieces,
          },
          reason: created.reason,
        });
        rows.push(created);
      }
      return rows;
    });
  }

  findById(id: string) {
    return this.prisma.reprocess.findUnique({ where: { id } });
  }

  /** Revierte un reproceso vigente: el filtro `revertedAt: null` es el candado y el rastro va en la misma transacción. */
  revert({ id, reason, revertedById, at }: RevertInput) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.reprocess.updateMany({
        where: { id, revertedAt: null },
        data: { revertedAt: at, revertedById, revertReason: reason },
      });
      if (count === 0) {
        throw new Conflict('Ya se revirtió.', 'ALREADY_REVERTED');
      }
      await writeAudit(tx, {
        action: 'REPROCESS_REVERTED',
        entity: 'Reprocess',
        entityId: id,
        before: { reverted: false },
        after: { reverted: true },
        reason,
      });
      return tx.reprocess.findUniqueOrThrow({ where: { id } });
    });
  }

  listByOrder(orderId: string) {
    return this.prisma.reprocess.findMany({
      where: { orderId },
      orderBy: { createdAt: 'asc' },
    });
  }

  listAll() {
    return this.prisma.reprocess.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  listByDisc(discId: string) {
    return this.prisma.reprocess.findMany({
      where: { discId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }
}
