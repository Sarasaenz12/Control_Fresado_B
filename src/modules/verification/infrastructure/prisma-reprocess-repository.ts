import { Injectable } from '@nestjs/common';
import { writeAudit } from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  ReprocessRepository,
  type NewReprocess,
} from '../application/reprocess-repository.js';

@Injectable()
export class PrismaReprocessRepository extends ReprocessRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  create(input: NewReprocess) {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.reprocess.create({ data: input });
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
      return created;
    });
  }

  listByOrder(orderId: string) {
    return this.prisma.reprocess.findMany({
      where: { orderId },
      orderBy: { createdAt: 'asc' },
    });
  }
}
