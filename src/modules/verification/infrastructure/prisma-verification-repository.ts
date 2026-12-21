import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { writeAudit } from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  VerificationRepository,
  type DiscrepancyAudit,
  type NewVerification,
  type RevertInput,
} from '../application/verification-repository.js';

/** El cambio de discrepancia queda en el historial del procedimiento (así lo ve la ficha de la orden). */
const auditDiscrepancy = (tx: Prisma.TransactionClient, d: DiscrepancyAudit) =>
  writeAudit(tx, {
    action: d.action,
    entity: 'OrderProcedure',
    entityId: d.procedureId,
    before: { ...d.before },
    after: { ...d.after },
    reason: d.reason,
  });

@Injectable()
export class PrismaVerificationRepository extends VerificationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create(input: NewVerification, discrepancy?: DiscrepancyAudit | null) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.verification.create({ data: input });
        await writeAudit(tx, {
          action: 'VERIFICATION_CREATED',
          entity: 'Verification',
          entityId: created.id,
          after: {
            orderId: created.orderId,
            procedureId: created.procedureId,
            discId: created.discId,
            pieces: created.pieces,
            areaWarning: created.areaWarning,
          },
        });
        if (discrepancy) await auditDiscrepancy(tx, discrepancy);
        return created;
      });
    } catch (error) {
      // La restricción única (procedimiento, disco) es el candado: dos confirmaciones simultáneas no pasan las dos.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new Conflict(
          'Ese procedimiento ya se confirmó con ese disco.',
          'VERIFICATION_EXISTS',
        );
      }
      throw error;
    }
  }

  /**
   * Revierte una verificación vigente: el filtro `revertedAt: null` es el candado (dos reversiones simultáneas no pasan
   * las dos) y el rastro va en la misma transacción.
   */
  revert({ id, reason, revertedById, at, discrepancy }: RevertInput) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.verification.updateMany({
        where: { id, revertedAt: null },
        data: { revertedAt: at, revertedById, revertReason: reason },
      });
      if (count === 0) {
        throw new Conflict('Ya se revirtió.', 'ALREADY_REVERTED');
      }
      await writeAudit(tx, {
        action: 'VERIFICATION_REVERTED',
        entity: 'Verification',
        entityId: id,
        before: { reverted: false },
        after: { reverted: true },
        reason,
      });
      if (discrepancy) await auditDiscrepancy(tx, discrepancy);
      return tx.verification.findUniqueOrThrow({ where: { id } });
    });
  }

  findById(id: string) {
    return this.prisma.verification.findUnique({ where: { id } });
  }

  listByOrder(orderId: string) {
    return this.prisma.verification.findMany({
      where: { orderId },
      orderBy: { verifiedAt: 'asc' },
    });
  }

  listActive() {
    return this.prisma.verification.findMany({
      where: { revertedAt: null },
      orderBy: { verifiedAt: 'asc' },
    });
  }

  listByDisc(discId: string) {
    return this.prisma.verification.findMany({
      where: { discId },
      orderBy: [{ verifiedAt: 'desc' }, { id: 'desc' }],
    });
  }
}
