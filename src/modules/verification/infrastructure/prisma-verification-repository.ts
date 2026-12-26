import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { readAudit, writeAudit } from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  VerificationRepository,
  type DiscrepancyAudit,
  type DiscrepancyEvent,
  type NewVerification,
  type RevertInput,
  type VerificationRecord,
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

  async createMany(
    inputs: NewVerification[],
    discrepancy?: DiscrepancyAudit | null,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const rows: VerificationRecord[] = [];
        for (const input of inputs) rows.push(await this.createOne(tx, input));
        if (discrepancy) await auditDiscrepancy(tx, discrepancy);
        return rows;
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

  private async createOne(tx: Prisma.TransactionClient, data: NewVerification) {
    const created = await tx.verification.create({ data });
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
    return created;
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

  async findDiscIds(ids: string[]) {
    const rows = await this.prisma.verification.findMany({
      where: { id: { in: ids } },
      select: { id: true, discId: true },
    });
    return new Map(rows.map((r) => [r.id, r.discId]));
  }

  async listDiscrepancyEvents() {
    const entries = await readAudit(this.prisma, [
      'DISCREPANCY_DETECTED',
      'DISCREPANCY_RESOLVED',
    ]);
    // Los escribe solo `auditDiscrepancy`, con esta misma forma.
    return entries.map(
      (e) =>
        ({
          action: e.action,
          procedureId: e.entityId,
          before: e.before,
          after: e.after,
          at: e.occurredAt,
        }) as unknown as DiscrepancyEvent,
    );
  }

  listByDisc(discId: string) {
    return this.prisma.verification.findMany({
      where: { discId },
      orderBy: [{ verifiedAt: 'desc' }, { id: 'desc' }],
    });
  }
}
